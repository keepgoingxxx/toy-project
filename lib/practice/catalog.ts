// Every practice video: the prepared ones bundled with the app, plus the ones
// users added, made clip by clip on the server (stored in Supabase, shared by all).

import { createClient } from "@/lib/supabase/server";
import { clipEndSec, joinClips } from "@/lib/transcription/clips";

import type { PracticeSentence } from "./material";
import { findVideo, VIDEOS } from "./videos";

export type ClipFailure = "quota" | "error";

/** The first clip after the ready part of a video: not asked for yet, being made, or failed. */
export type PendingClip = { idx: number; status: "none" | "making" | "failed"; failure: ClipFailure | null };

export type VideoSummary = {
  id: string;
  title: string;
  channel: string;
  durationSec: number;
  /** Sentences made so far (all of them for prepared or finished videos). */
  sentenceCount: number;
  /** Transcribed by AI without human review. */
  aiMade: boolean;
  /** Every clip is ready, so the sentence count is final. */
  complete: boolean;
  /** Where the ready part of the video ends. */
  madeUntilSec: number;
  /** Null once complete. */
  pending: PendingClip | null;
};

/** A clip still "making" after this long is treated as failed (e.g. the server restarted). */
const STALL_MS = 3 * 60 * 1000;

type ClipRow = {
  idx: number;
  status: "making" | "ready" | "failed";
  failure: ClipFailure | null;
  sentence_count: number;
  updated_at: string;
  sentences?: PracticeSentence[];
};
type VideoRow = {
  id: string;
  title: string;
  channel: string;
  duration_sec: number;
  clips_total: number;
  user_video_clips: ClipRow[];
};

const CLIP_COLUMNS = "idx, status, failure, sentence_count, updated_at";

/** The clips that are ready from the start with no gap, and the state of the one after them. */
function readyPart(row: VideoRow) {
  const byIdx = new Map(row.user_video_clips.map((c) => [c.idx, c]));
  const ready: ClipRow[] = [];
  while (ready.length < row.clips_total && byIdx.get(ready.length)?.status === "ready") ready.push(byIdx.get(ready.length)!);
  const complete = ready.length === row.clips_total;
  let pending: PendingClip | null = null;
  if (!complete) {
    const next = byIdx.get(ready.length);
    const stalled = next?.status === "making" && Date.now() - new Date(next.updated_at).getTime() > STALL_MS;
    pending = {
      idx: ready.length,
      status: !next ? "none" : stalled ? "failed" : next.status === "making" ? "making" : "failed",
      failure: !next ? null : stalled ? "error" : next.failure,
    };
  }
  return { ready, complete, pending };
}

function summary(row: VideoRow, sentenceCount: number): VideoSummary {
  const { ready, complete, pending } = readyPart(row);
  return {
    id: row.id,
    title: row.title,
    channel: row.channel,
    durationSec: row.duration_sec,
    sentenceCount,
    aiMade: true,
    complete,
    madeUntilSec: ready.length === 0 ? 0 : Math.min(clipEndSec(ready.length - 1), row.duration_sec),
    pending,
  };
}

const prepared = (v: (typeof VIDEOS)[number]): VideoSummary => ({
  id: v.id,
  title: v.title,
  channel: v.channel,
  durationSec: v.durationSec,
  sentenceCount: v.sentences.length,
  aiMade: false,
  complete: true,
  madeUntilSec: v.durationSec,
  pending: null,
});

/** Prepared videos first, then user-added ones, newest first. */
export async function listVideos(): Promise<VideoSummary[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("user_videos")
    .select(`id, title, channel, duration_sec, clips_total, user_video_clips(${CLIP_COLUMNS})`)
    .order("created_at", { ascending: false });
  if (error) console.error("Could not list user videos", error);
  const rows = ((data ?? []) as VideoRow[]).filter((row) => !VIDEOS.some((v) => v.id === row.id));

  // Finished videos show "n / N", so they need the count after boundary duplicates are dropped.
  const finished = rows.filter((row) => readyPart(row).complete).map((row) => row.id);
  const exact = new Map<string, number>();
  if (finished.length) {
    const { data: clips } = await supabase
      .from("user_video_clips")
      .select("video_id, idx, sentences")
      .in("video_id", finished)
      .order("idx");
    for (const id of finished) {
      const own = (clips ?? []).filter((c) => c.video_id === id).map((c) => c.sentences as PracticeSentence[]);
      exact.set(id, joinClips(own).length);
    }
  }
  const added = rows.map((row) =>
    summary(row, exact.get(row.id) ?? readyPart(row).ready.reduce((n, c) => n + c.sentence_count, 0)),
  );
  return [...VIDEOS.map(prepared), ...added];
}

/** One video's summary and the sentences made so far, in order. */
export async function getVideo(id: string): Promise<{ video: VideoSummary; sentences: PracticeSentence[] } | null> {
  const bundled = findVideo(id);
  if (bundled) return { video: prepared(bundled), sentences: bundled.sentences };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("user_videos")
    .select(`id, title, channel, duration_sec, clips_total, user_video_clips(${CLIP_COLUMNS}, sentences)`)
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const row = data as VideoRow;
  const sentences = joinClips(readyPart(row).ready.map((c) => c.sentences ?? []));
  return { video: summary(row, sentences.length), sentences };
}
