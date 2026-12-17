// Makes clips of user-added videos after the request that asked for them has
// been answered. Writes go through the requesting user's session, which the
// clip policies allow only while that user holds a clip being made.

import { createClient as createSupabaseClient, type SupabaseClient } from "@supabase/supabase-js";

import { clipRange, clipSentences } from "./clips";
import { QuotaExhaustedError, transcribeClip } from "./gemini";

/** A client that acts as the user for the length of one job, independent of request cookies. */
function jobClient(accessToken: string) {
  return createSupabaseClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function makeClip(supabase: SupabaseClient, videoId: string, idx: number, durationSec: number) {
  const clip = supabase.from("user_video_clips");
  try {
    const answer = await transcribeClip(videoId, clipRange(idx, durationSec));
    const sentences = clipSentences(answer, idx, durationSec);
    const { error } = await clip.update({ status: "ready", failure: null, sentences }).eq("video_id", videoId).eq("idx", idx);
    if (error) throw error;
  } catch (error) {
    const failure = error instanceof QuotaExhaustedError ? "quota" : "error";
    if (failure === "error") console.error(`Clip ${idx} of ${videoId} failed`, error);
    await clip.update({ status: "failed", failure }).eq("video_id", videoId).eq("idx", idx);
  }
}

/** Makes the given clips one after another; each must already be claimed by this user. */
export async function makeClips(accessToken: string, videoId: string, indexes: number[]) {
  const supabase = jobClient(accessToken);
  const { data, error } = await supabase.from("user_videos").select("duration_sec").eq("id", videoId).single();
  if (error) {
    console.error(`Could not read ${videoId}`, error);
    return;
  }
  for (const idx of indexes) await makeClip(supabase, videoId, idx, data.duration_sec);
}
