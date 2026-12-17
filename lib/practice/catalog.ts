// Every practice video: the prepared ones bundled with the app, plus the ones
// users added and the server transcribed (stored in Supabase, shared by all).

import { createClient } from "@/lib/supabase/server";

import type { PracticeSentence } from "./material";
import { findVideo, VIDEOS } from "./videos";

export type TranscriptionFailure = "quota" | "no_speech" | "error";

export type VideoSummary = {
  id: string;
  title: string;
  channel: string;
  durationSec: number;
  sentenceCount: number;
  /** Transcribed by AI without human review. */
  aiMade: boolean;
  status: "ready" | "transcribing" | "failed";
  failure: TranscriptionFailure | null;
  clipsDone: number;
  clipsTotal: number;
};

/** A job with no progress for this long is treated as stopped (e.g. the server restarted). */
const STALL_MS = 10 * 60 * 1000;

type Row = {
  id: string;
  title: string;
  channel: string;
  duration_sec: number;
  status: VideoSummary["status"];
  failure: TranscriptionFailure | null;
  clips_done: number;
  clips_total: number;
  sentence_count: number;
  updated_at: string;
};
const SUMMARY_COLUMNS = "id, title, channel, duration_sec, status, failure, clips_done, clips_total, sentence_count, updated_at";

function fromRow(row: Row): VideoSummary {
  const stalled = row.status === "transcribing" && Date.now() - new Date(row.updated_at).getTime() > STALL_MS;
  return {
    id: row.id,
    title: row.title,
    channel: row.channel,
    durationSec: row.duration_sec,
    sentenceCount: row.sentence_count,
    aiMade: true,
    status: stalled ? "failed" : row.status,
    failure: stalled ? "error" : row.failure,
    clipsDone: row.clips_done,
    clipsTotal: row.clips_total,
  };
}

const prepared = (v: (typeof VIDEOS)[number]): VideoSummary => ({
  id: v.id,
  title: v.title,
  channel: v.channel,
  durationSec: v.durationSec,
  sentenceCount: v.sentences.length,
  aiMade: false,
  status: "ready",
  failure: null,
  clipsDone: 0,
  clipsTotal: 0,
});

/** Prepared videos first, then user-added ones that are ready or still being made, newest first. */
export async function listVideos(): Promise<VideoSummary[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("user_videos")
    .select(SUMMARY_COLUMNS)
    .in("status", ["ready", "transcribing"])
    .order("created_at", { ascending: false });
  if (error) console.error("Could not list user videos", error);
  const added = ((data ?? []) as Row[])
    .filter((row) => !VIDEOS.some((v) => v.id === row.id))
    .map(fromRow)
    .filter((v) => v.status !== "failed");
  return [...VIDEOS.map(prepared), ...added];
}

/** One video's summary and, once it is ready, its sentences. */
export async function getVideo(id: string): Promise<{ video: VideoSummary; sentences: PracticeSentence[] | null } | null> {
  const bundled = findVideo(id);
  if (bundled) return { video: prepared(bundled), sentences: bundled.sentences };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("user_videos")
    .select(`${SUMMARY_COLUMNS}, sentences`)
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const video = fromRow(data as Row);
  return { video, sentences: video.status === "ready" ? (data.sentences as PracticeSentence[]) : null };
}
