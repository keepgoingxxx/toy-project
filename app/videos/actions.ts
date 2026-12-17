"use server";

import { redirect } from "next/navigation";
import { after } from "next/server";

import { findVideo } from "@/lib/practice/videos";
import { createClient } from "@/lib/supabase/server";
import { clipCount, MAX_DURATION_SEC } from "@/lib/transcription/clips";
import { runTranscription } from "@/lib/transcription/run";
import { parseVideoId } from "@/lib/transcription/youtube-id";

export type AddVideoError = "invalid" | "too_long" | "unplayable" | "login";

/** Title and channel from YouTube's public oEmbed endpoint; null when the video can't be embedded. */
async function oEmbed(id: string): Promise<{ title: string; channel: string } | null> {
  const url = `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}`;
  const res = await fetch(url, { cache: "no-store" }).catch(() => null);
  if (!res?.ok) return null;
  const data = (await res.json()) as { title?: string; author_name?: string };
  return data.title ? { title: data.title, channel: data.author_name ?? "" } : null;
}

/**
 * Starts making a practice video from a YouTube address. `durationSec` comes
 * from the browser's player; the server still stops at MAX_DURATION_SEC.
 * Redirects to the video on success or when it already exists.
 */
export async function addVideo(input: string, durationSec: number): Promise<{ error: AddVideoError }> {
  const id = parseVideoId(input);
  if (!id) return { error: "invalid" };
  if (findVideo(id)) redirect(`/videos/${id}`);

  const supabase = await createClient();
  const { data: existing } = await supabase.from("user_videos").select("id").eq("id", id).maybeSingle();
  if (existing) redirect(`/videos/${id}`);

  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims) return { error: "login" };
  if (!(durationSec > 0)) return { error: "unplayable" };
  if (durationSec > MAX_DURATION_SEC) return { error: "too_long" };

  const meta = await oEmbed(id);
  if (!meta) return { error: "unplayable" };

  // A fresh token so the job can keep writing for up to an hour after this request.
  const { data: refreshed } = await supabase.auth.refreshSession();
  const token = refreshed.session?.access_token;
  if (!token) return { error: "login" };

  const duration = Math.min(Math.ceil(durationSec), MAX_DURATION_SEC);
  const { error } = await supabase.from("user_videos").insert({
    id,
    title: meta.title,
    channel: meta.channel,
    duration_sec: duration,
    clips_total: clipCount(duration),
    requested_by: auth.claims.sub,
  });
  // 23505: someone else added the same video a moment ago.
  if (error && error.code !== "23505") throw error;
  if (!error) after(() => runTranscription(token, id));
  redirect(`/videos/${id}`);
}

/** Takes over a failed or stalled video and continues from the clips already made. */
export async function retryVideo(id: string): Promise<{ error?: "login" }> {
  const supabase = await createClient();
  const { data: refreshed } = await supabase.auth.refreshSession();
  const token = refreshed.session?.access_token;
  if (!token) return { error: "login" };
  const { data: claimed, error } = await supabase.rpc("claim_user_video", { video_id: id });
  if (error) throw error;
  if (claimed) after(() => runTranscription(token, id));
  return {};
}
