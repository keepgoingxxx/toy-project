// Runs one user-added video's transcription after the request that started it
// has been answered. Writes go through the requesting user's session, which the
// row's policies allow only while the video is unfinished.

import { createClient as createSupabaseClient, type SupabaseClient } from "@supabase/supabase-js";

import { coverageGaps, type PracticeSentence } from "@/lib/practice/material";
import { buildSentences } from "@/lib/practice/sentences";
import type { Cue } from "@/lib/practice/srt";

import { clipRange, mergeClips, ownCues } from "./clips";
import { glossSentences, QuotaExhaustedError, transcribeClip } from "./gemini";

const CONCURRENCY = 2;
const GLOSS_BATCH = 40;
/** Fewer spoken words than this means there is nothing to practice. */
const MIN_WORDS = 10;

/** A client that acts as the user for the length of one job, independent of request cookies. */
function jobClient(accessToken: string) {
  return createSupabaseClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function runTranscription(accessToken: string, videoId: string) {
  const supabase = jobClient(accessToken);
  try {
    await transcribe(supabase, videoId);
  } catch (error) {
    const failure = error instanceof QuotaExhaustedError ? "quota" : error instanceof NoSpeechError ? "no_speech" : "error";
    if (failure === "error") console.error(`Transcription of ${videoId} failed`, error);
    await supabase.from("user_videos").update({ status: "failed", failure }).eq("id", videoId);
  }
}

class NoSpeechError extends Error {}

async function transcribe(supabase: SupabaseClient, videoId: string) {
  const { data: row, error } = await supabase
    .from("user_videos")
    .select("duration_sec, clips_total, clips")
    .eq("id", videoId)
    .single();
  if (error) throw error;
  const duration: number = row.duration_sec;
  const saved = (row.clips ?? []) as (Cue[] | null)[];
  const clips: (Cue[] | null)[] = Array.from({ length: row.clips_total }, (_, i) => saved[i] ?? null);

  // Saves run one after another and send the latest state, so an older snapshot never lands last.
  let saving: Promise<unknown> = Promise.resolve();
  type Saved = { data: unknown[] | null; error: unknown };
  const saveClips = (): Promise<Saved> =>
    (saving = saving.then(() =>
      supabase
        .from("user_videos")
        .update({ clips, clips_done: clips.filter(Boolean).length })
        .eq("id", videoId)
        .select("id"),
    )) as Promise<Saved>;
  // No row updated: another user took the video over, or the session ran out.
  // Stop instead of spending quota on work nobody can save.
  const assertSaved = ({ data, error }: Saved) => {
    if (error) throw error;
    if (!data?.length) throw new Error("Lost write access to the video");
  };

  let next = 0;
  const worker = async () => {
    for (let i = next++; i < clips.length; i = next++) {
      if (clips[i]) continue;
      const { from, to } = clipRange(i, duration);
      let cues: Cue[] = [];
      // An empty answer is sometimes a hiccup; ask once more before treating the minute as silent.
      for (let attempt = 0; attempt < 2 && cues.length === 0; attempt++) {
        cues = await transcribeClip(videoId, from, to);
      }
      clips[i] = ownCues(cues, i, duration);
      assertSaved(await saveClips());
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  await saving;

  const timed = buildSentences(mergeClips(clips as Cue[][]));
  if (timed.flatMap((s) => s.text.split(" ")).length < MIN_WORDS) throw new NoSpeechError();

  const round = (t: number) => Math.round(t * 1000) / 1000;
  const sentences: PracticeSentence[] = timed.map((s) => ({
    text: s.text,
    start: round(s.start),
    end: round(Math.min(s.end, duration)),
    meanings: { g: s.text.split(" ").map(() => null), ph: [] },
  }));

  // Two rounds: the second asks again only for sentences that still have gaps.
  for (let pass = 0; pass < 2; pass++) {
    const missing = sentences
      .map((s, i) => i)
      .filter((i) => coverageGaps(sentences[i].text, sentences[i].meanings).length > 0);
    for (let b = 0; b < missing.length; b += GLOSS_BATCH) {
      const batch = missing.slice(b, b + GLOSS_BATCH);
      const meanings = await glossSentences(batch.map((i) => sentences[i].text));
      // Touches updated_at so a long gloss phase is not mistaken for a stopped job.
      assertSaved(await supabase.from("user_videos").update({ clips_done: clips.length }).eq("id", videoId).select("id"));
      batch.forEach((i, k) => {
        if (coverageGaps(sentences[i].text, meanings[k]).length < coverageGaps(sentences[i].text, sentences[i].meanings).length) {
          sentences[i].meanings = meanings[k];
        }
      });
    }
  }

  const { error: saveError } = await supabase
    .from("user_videos")
    .update({ status: "ready", failure: null, sentences })
    .eq("id", videoId);
  if (saveError) throw saveError;
}
