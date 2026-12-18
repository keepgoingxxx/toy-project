// Makes clips of user-added videos after the request that asked for them has
// been answered. Writes go through the requesting user's session, which the
// clip policies allow only while that user holds a clip being made.

import { createClient as createSupabaseClient, type SupabaseClient } from "@supabase/supabase-js";

import { clipRange, clipSentences } from "./clips";
import { QuotaExhaustedError, transcribeClip } from "./gemini";
import { verifyTiming } from "./verify-timing";

/** A client that acts as the user for the length of one job, independent of request cookies. */
function jobClient(accessToken: string) {
  return createSupabaseClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function makeClip(supabase: SupabaseClient, videoId: string, idx: number, durationSec: number, deadline: number, later: number) {
  // An old worker must never overwrite a later claim, even by the same account.
  const finish = (values: Record<string, unknown>) => supabase.from("user_video_clips")
    .update(values).eq("video_id", videoId).eq("idx", idx).eq("status", "making")
    .lt("updated_at", new Date(deadline).toISOString());
  try {
    const answer = await transcribeClip(videoId, clipRange(idx, durationSec), deadline);
    const draft = clipSentences(answer, idx, durationSec);
    // 다음 구간마다 60초, 최종 DB 기록에 5초를 남긴다.
    const sentences = await verifyTiming(videoId, idx, durationSec, draft, deadline - 5000 - later * 60000);
    const { error } = await finish({ status: "ready", failure: null, sentences });
    if (error) throw error;
  } catch (error) {
    const failure = error instanceof QuotaExhaustedError ? "quota" : "error";
    if (failure === "error") console.error(`Clip ${idx} of ${videoId} failed`, error);
    const result = await finish({ status: "failed", failure });
    if (result.error) console.error("자막 실패 상태 저장 오류", result.error);
  }
}

/** Makes the given clips one after another; each must already be claimed by this user. */
export async function makeClips(accessToken: string, videoId: string, indexes: number[], deadline: number) {
  const supabase = jobClient(accessToken);
  const { data, error } = await supabase.from("user_videos").select("duration_sec").eq("id", videoId).single();
  if (error) {
    console.error(`Could not read ${videoId}`, error);
    return;
  }
  for (const [i, idx] of indexes.entries()) {
    await makeClip(supabase, videoId, idx, data.duration_sec, deadline, indexes.length - i - 1);
  }
}
