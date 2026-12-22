// Every practice video: the prepared ones bundled with the app, plus the ones
// users added, made clip by clip on the server (stored in Supabase, shared by all).

import { createClient } from "@/lib/supabase/server";
import { overlay, type Change } from "./sync-plan";
import { STALL_MS } from "@/lib/transcription/timing";
import { clipEndSec, joinClips } from "@/lib/transcription/clips";

import type { PracticeSentence } from "./material";
import { reviewedTiming } from "./reviewed-timing";
import { findVideo, practiceIndex, VIDEOS } from "./videos";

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
  merged_sentence_count?: number | null;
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

function summary(row: VideoRow, sentenceCount: number, part: ReturnType<typeof readyPart>): VideoSummary {
  const { ready, complete, pending } = part;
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
  const columns = "id, title, channel, duration_sec, clips_total";
  const fetchList = (fields: string) => supabase.from("user_videos")
    .select(`${fields}, user_video_clips(${CLIP_COLUMNS})`)
    .order("created_at", { ascending: false });
  let response = await fetchList(`${columns}, merged_sentence_count`);
  if (response.error?.code === "42703" || response.error?.code === "PGRST204") {
    response = await fetchList(columns);
  }
  const { data, error } = response;
  if (error) console.error("Could not list user videos", error);
  const rows = ((data ?? []) as unknown as VideoRow[]).filter((row) => !VIDEOS.some((v) => v.id === row.id));

  const added = rows.map((row) => {
    const part = readyPart(row);
    const count = (part.complete ? row.merged_sentence_count : null)
      ?? part.ready.reduce((n, c) => n + c.sentence_count, 0);
    return summary(row, count, part);
  });

  // Compatibility while the migration rolls out: only multi-clip videos need merging.
  const finished = added.filter((v, i) => v.complete && rows[i].merged_sentence_count == null
    && rows[i].user_video_clips.filter((c) => c.sentence_count > 0).length > 1);
  // Bound URL length and keep each query below the row limit (at most 11 clips/video).
  const batchSize = 50;
  for (let offset = 0; offset < finished.length; offset += batchSize) {
    const batch = finished.slice(offset, offset + batchSize);
    const { data: clips, error: clipError } = await supabase
      .from("user_video_clips")
      .select("video_id, idx, sentences")
      .in("video_id", batch.map((v) => v.id))
      .order("idx");
    if (clipError) {
      console.error("Could not count merged sentences", clipError);
      continue;
    }
    const grouped = new Map<string, PracticeSentence[][]>();
    for (const clip of clips ?? []) {
      const group = grouped.get(clip.video_id) ?? [];
      group.push(clip.sentences as PracticeSentence[]);
      grouped.set(clip.video_id, group);
    }
    for (const video of batch) {
      const group = grouped.get(video.id);
      // A partial response must not replace the metadata count with a truncated one.
      if (group && group.reduce((sum, clip) => sum + clip.length, 0) === video.sentenceCount) {
        video.sentenceCount = joinClips(group).length;
      }
    }
  }
  return [...VIDEOS.filter((video) => !video.hiddenFromHome).map(prepared), ...added];
}

/** One video's summary and the sentences made so far, in order. */
async function originalVideo(id: string): Promise<{ video: VideoSummary; sentences: PracticeSentence[] } | null> {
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
  const part = readyPart(row);
  const sentences = reviewedTiming(id, joinClips(part.ready.map((c) => c.sentences ?? [])));
  return { video: summary(row, sentences.length, part), sentences };
}

export async function syncSource(id: string) {
  const original = await originalVideo(id);
  if (!original) return null;
  const db = await createClient();
  const result = original.video.complete ? await db.rpc("read_video_sync", { p_id: id }) : null;
  const data = result?.data;
  const active: Change[] = data?.active ?? [];
  const sentences = overlay(original.sentences, active, original.video.durationSec);
  return {
    ...original, sentences: sentences ?? original.sentences, original: original.sentences,
    revision: data?.revision ?? 0, undo: Boolean(data?.undo),
    available: Boolean(result && !result.error), active: sentences ? active : [],
  };
}

export async function getVideo(id: string) {
  const source = await syncSource(id);
  return source ? { video: source.video, sentences: source.sentences } : null;
}

/** Resolve only the videos referenced by this user's review rows, once per batch. */
export async function reviewVideos(rows: { video_id: string }[]) {
  const videos = new Map<string, { title: string; sentences: PracticeSentence[] }>(
    VIDEOS.map((v) => [v.id, v]),
  );
  const ids = [...new Set(rows.map((r) => r.video_id))].filter((id) => !videos.has(id) && /^[\w-]{11}$/.test(id));
  if (!ids.length) return videos;
  const supabase = await createClient();
  for (let i = 0; i < ids.length; i += 50) {
    const { data, error } = await supabase
      .from("user_videos")
      .select(`id, title, clips_total, user_video_clips(${CLIP_COLUMNS}, sentences)`)
      .in("id", ids.slice(i, i + 50));
    if (error) {
      console.error("복습 영상 조회 실패", error);
      continue;
    }
    for (const row of (data ?? []) as VideoRow[]) {
      const sentences = reviewedTiming(row.id, joinClips(readyPart(row).ready.map((c) => c.sentences ?? [])));
      videos.set(row.id, { title: row.title, sentences });
    }
  }
  return videos;
}

type ReviewRow = { video_id: string; sentence_index: number; sentence_text: string };
type Match = { title: string; at: number | null; ko?: string };

/** Keep the original row as the key: one sentence may have several saved words. */
export async function reviewMatches(rows: ReviewRow[]) {
  const matches = new Map<ReviewRow, Match>();
  const pending: ReviewRow[] = [];
  const resolve = (row: ReviewRow, video: { title: string; sentences: PracticeSentence[] }) => {
    const at = practiceIndex(row, video.sentences);
    matches.set(row, { title: video.title, at, ko: at === null ? undefined : video.sentences[at]?.ko });
  };
  for (const row of rows) {
    const video = findVideo(row.video_id);
    if (video) resolve(row, video);
    else if (/^[\w-]{11}$/.test(row.video_id)) pending.push(row);
  }
  if (!pending.length) return matches;
  const supabase = await createClient();
  for (let offset = 0; offset < pending.length; offset += 50) {
    const batch = pending.slice(offset, offset + 50);
    const { data, error } = await supabase.rpc("review_sentences", {
      p_rows: batch.map(({ video_id, sentence_index, sentence_text }) => ({ video_id, sentence_index, sentence_text })),
    });
    if (error) {
      // Older installations still need the original lookup until the migration runs.
      if (error.code === "PGRST202" || error.code === "42883") {
        const videos = await reviewVideos(batch);
        for (const row of batch) {
          const video = videos.get(row.video_id);
          if (video) resolve(row, video);
        }
      } else console.error("복습 문장 조회 실패", error.code);
      continue;
    }
    for (const item of data ?? []) {
      const row = batch[item.item];
      if (row) matches.set(row, { title: item.title, at: item.matched_index, ko: item.ko ?? undefined });
    }
  }
  return matches;
}
