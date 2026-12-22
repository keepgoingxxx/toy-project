"use server";

import { withKey } from "@/lib/transcription/job-key";
import { personalKey } from "@/lib/transcription/personal-key";

import { createClient } from "@/lib/supabase/server";
import { getVideo } from "@/lib/practice/catalog";
import { segment, zeroTrim } from "@/lib/practice/segment";
import { type Issue, type ReviewResult } from "@/lib/practice/sync-report";
import { reviewAudio, QuotaExhaustedError } from "@/lib/transcription/gemini";
import { alignedEdges } from "@/lib/transcription/word-alignment";

const focus: Record<Issue, string> = {
  first: "Listen for an omitted initial syllable or short initial word.",
  last: "Find the last audible syllable including the final consonant.",
  next: "Separate any speech from the following sentence.",
  text: "Check the actual words independently, including contractions and omitted words.",
};
const cooldown = new Map<string, number>();
const normalize = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

export async function recheck(
  id: string,
  index: number,
  start: number,
  end: number,
  issue: Issue,
): Promise<ReviewResult> {
  const stale = { error: "자막이 변경됐거나 찾을 수 없어요. 새로고침해 주세요." };
  if (
    typeof id !== "string" ||
    !/^[\w-]{11}$/.test(id) ||
    !Number.isSafeInteger(index) ||
    index < 0 ||
    typeof issue !== "string" ||
    !Object.hasOwn(focus, issue)
  )
    return stale;
  try {
    const { data } = await (await createClient()).auth.getClaims();
    const user = data?.claims?.sub;
    if (!user) return { error: "로그인 후 신고할 수 있어요." };
    const found = await getVideo(id);
    const line = found?.sentences[index];
    if (!found || !line || line.start !== start || line.end !== end) return stale;
    const now = Date.now();
    for (const [key, expires] of cooldown) if (expires <= now) cooldown.delete(key);
    if (cooldown.has(user)) return { error: "잠시 후 다시 시도해 주세요. 요청 간격은 15초예요." };
    cooldown.set(user, now + 15000);
    // 운영 로그에는 계정·답안·대본을 남기지 않는다.
    console.info("sync-report", { id, index, start, end, issue });
    const from = Math.max(0, Math.floor(start - 3));
    const to = Math.min(found.video.durationSec, Math.ceil(end + 3));
    if (to - from > 30 || line.text.length > 800)
      return { error: "신고를 기록했어요. 긴 문장은 수동으로 조절해 주세요." };
    const response = await withKey(await personalKey(data.claims), () => reviewAudio(
      id,
      { from, to },
      [{ id: index, text: line.text }],
      now + 24000,
      focus[issue],
    ));
    if (
      !response ||
      typeof response !== "object" ||
      !("timings" in response) ||
      !Array.isArray(response.timings) ||
      response.timings.length !== 1 ||
      response.timings[0]?.id !== index
    ) {
      return { error: "분석 응답을 확인할 수 없어요. 기존 구간을 유지합니다." };
    }
    const t = response.timings[0];
    const heard = typeof t.heard === "string" ? t.heard.trim().slice(0, 800) : "";
    if (heard && normalize(heard) !== normalize(line.text)) return { correction: null, heard };
    const edges = alignedEdges(line.text, t.wordEdges, t.start, t.end);
    if (!edges || t.matched !== true || (issue === "text" && !heard)) return { correction: null };
    const first = edges[0],
      last = edges[edges.length - 1];
    if (first < from || last > to || last - first < 0.15) return { correction: null };
    const video = { ...found.video, sentences: found.sentences };
    const base = segment(video, index, 0, zeroTrim);
    // 다음 문장이 섞일 때는 끝 여백을 빼고, 반올림 때문에 마지막 음절이 잘리지 않게 한다.
    const endPadding = issue === "next" ? 0 : 0.1;
    const endSteps = (Math.min(to, last + endPadding) - base.end) * 10;
    const correction = {
      start: Math.round((Math.max(0, first - 0.1) - base.start) * 10),
      end: issue === "next" ? Math.ceil(endSteps - 1e-8) : Math.round(endSteps + 1e-8),
    };
    if (Math.max(Math.abs(correction.start), Math.abs(correction.end)) > 20) return { correction: null };
    const actual = segment(video, index, 0, correction);
    if (actual.start > first || actual.end + 1e-8 < last) return { correction: null };
    return { correction };
  } catch (e) {
    return {
      error:
        e instanceof QuotaExhaustedError
          ? "분석 할당량을 소진했어요. 나중에 다시 시도해 주세요."
          : "재분석에 실패했어요. 기존 구간은 유지됩니다.",
    };
  }
}
