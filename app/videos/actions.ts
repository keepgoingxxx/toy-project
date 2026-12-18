"use server";

import { redirect } from "next/navigation";
import { after } from "next/server";

import { findVideo } from "@/lib/practice/videos";
import { createClient } from "@/lib/supabase/server";
import { clipCount, MAX_DURATION_SEC } from "@/lib/transcription/clips";
import { JOB_BUDGET_MS } from "@/lib/transcription/timing";
import { makeClips } from "@/lib/transcription/run";
import { parseVideoId } from "@/lib/transcription/youtube-id";

export type AddVideoError = "invalid" | "too_long" | "unplayable" | "login" | "blocked";

/** Clips made right after a video is added, so practice can start after the first. */
const FIRST_CLIPS = 2;

/** Title and channel from YouTube's public oEmbed endpoint; null when the video can't be embedded. */
async function oEmbed(id: string): Promise<{ title: string; channel: string } | null> {
  const url = `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}`;
  const res = await fetch(url, { cache: "no-store" }).catch(() => null);
  if (!res?.ok) return null;
  const data = (await res.json()) as { title?: string; author_name?: string };
  return data.title ? { title: data.title, channel: data.author_name ?? "" } : null;
}

type Supabase = Awaited<ReturnType<typeof createClient>>;

async function analysisBlocked(client: Supabase, uid: string) {
  const { data, error } = await client.from("analysis_blocks").select("user_id").eq("user_id", uid).maybeSingle();
  if (error) throw new Error("분석 권한을 확인하지 못했습니다.");
  return Boolean(data);
}

/** A fresh access token, so a clip job can keep writing after this request ends. */
async function freshToken(supabase: Supabase) {
  const { data } = await supabase.auth.refreshSession();
  return data.session?.access_token ?? null;
}

/** Claims the clips nobody is making yet and makes them after the response. */
async function startClips(supabase: Supabase, token: string, videoId: string, indexes: number[]) {
  const deadline = Date.now() + JOB_BUDGET_MS;
  const claimed: number[] = [];
  for (const idx of indexes) {
    const { data, error } = await supabase.rpc("claim_user_video_clip", { p_video_id: videoId, p_idx: idx });
    if (error) {
      // A failed prefetch must not orphan an already claimed first clip.
      if (!claimed.length) throw error;
      console.error("다음 구간 선점 실패", error);
      break;
    }
    if (data) claimed.push(idx);
  }
  if (claimed.length) after(() => makeClips(token, videoId, claimed, deadline));
}

/**
 * Adds a video from a YouTube address and starts making its first clips.
 * `durationSec` comes from the browser's player; the server still stops at
 * MAX_DURATION_SEC. Redirects to the video on success or when it already exists.
 */
export async function addVideo(input: string, durationSec: number): Promise<{ error: AddVideoError }> {
  const id = parseVideoId(input);
  if (!id) return { error: "invalid" };
  if (findVideo(id)) redirect(`/videos/${id}`);

  const supabase = await createClient();
  const { data: existing } = await supabase.from("user_videos").select("id").eq("id", id).maybeSingle();
  if (existing) redirect(`/videos/${id}`);

  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims?.sub) return { error: "login" };
  if (await analysisBlocked(supabase, auth.claims.sub)) return { error: "blocked" };
  if (!(durationSec > 0)) return { error: "unplayable" };
  if (durationSec > MAX_DURATION_SEC) return { error: "too_long" };

  const meta = await oEmbed(id);
  if (!meta) return { error: "unplayable" };

  const token = await freshToken(supabase);
  if (!token) return { error: "login" };

  const duration = Math.min(Math.ceil(durationSec), MAX_DURATION_SEC);
  const total = clipCount(duration);
  const { error } = await supabase.from("user_videos").insert({
    id,
    title: meta.title,
    channel: meta.channel,
    duration_sec: duration,
    clips_total: total,
    requested_by: auth.claims.sub,
  });
  // 23505: someone else added the same video a moment ago.
  if (error && error.code !== "23505") throw error;
  if (!error) {
    // The video already exists. Its watch screen can recover a failed first claim.
    await startClips(
      supabase,
      token,
      id,
      Array.from({ length: Math.min(FIRST_CLIPS, total) }, (_, i) => i),
    ).catch((err) => console.error("첫 구간 요청 실패", err));
  }
  redirect(`/videos/${id}`);
}

/**
 * Starts making one clip: the next one ahead of where someone is practicing,
 * or a failed or stalled one again. Does nothing if someone is already making it.
 */
export async function requestClip(videoId: string, idx: number): Promise<{ error?: "login" | "blocked" }> {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims?.sub) return { error: "login" };
  if (await analysisBlocked(supabase, auth.claims.sub)) return { error: "blocked" };
  const token = await freshToken(supabase);
  if (!token) return { error: "login" };
  await startClips(supabase, token, videoId, [idx]);
  return {};
}
