"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getVideo } from "@/lib/practice/catalog";
import {
  fingerprint,
  mergeTiming,
  readTiming,
  timingAdmin,
  validPoint,
  type Patch,
  type Point,
} from "@/lib/practice/timing-overrides";
import { clipCount, clipRange, clipSentences } from "@/lib/transcription/clips";
import { reviewAudio, transcribeClip } from "@/lib/transcription/gemini";

async function context(id: string) {
  if (typeof id !== "string" || !/^[\w-]{11}$/.test(id) || !(await timingAdmin())) throw new Error("forbidden");
  const found = await getVideo(id);
  if (!found) throw new Error("unknown video");
  const rows = found.sentences;
  const duration = found.video.durationSec;
  const timing = await readTiming(id, rows, duration);
  return { rows, duration, ...timing };
}

const normalize = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
export async function analyzeTiming(id: string, idx: number, run = true) {
  const usage = { calls: 0, tokens: 0, reported: 0 };
  const started = Date.now();
  try {
    const { rows, duration, sentences, revision } = await context(id);
    if (!Number.isInteger(idx) || idx < 0 || idx >= clipCount(duration)) throw new Error("index");
    const range = clipRange(idx, duration);
    const lines = rows.flatMap((row, i) =>
      row.start >= range.at && row.start < range.until ? [{ id: i, text: row.text }] : [],
    );
    if (!lines.length) return { error: "이 구간에 저장된 문장이 없어요.", usage };
    if (run && !process.env.GEMINI_API_KEY) return { error: "서버의 Gemini 키 설정을 확인하세요.", usage };
    range.to = Math.min(duration, Math.max(range.to, Math.ceil(rows[lines.at(-1)!.id].end + 1)));
    const warnings: string[] = [];
    const first = !run
      ? []
      : await transcribeClip(id, range, started + 60000, true, usage)
          .then((answer) => clipSentences(answer, idx, duration))
          .catch(() => {
            warnings.push("1차 분석 실패");
            return [];
          });
    const firstMs = Date.now() - started;
    const second = new Map<number, Point>();
    if (run)
      try {
        const raw = await reviewAudio(id, range, lines, started + 95000, usage);
        if (!raw || typeof raw !== "object" || !("timings" in raw) || !Array.isArray(raw.timings))
          throw new Error();
        const pending = new Set(lines.map((l) => l.id));
        for (const t of raw.timings) {
          if (!pending.delete(t.id)) throw new Error();
          if (t.matched === true && validPoint(t, range.to) && t.start >= range.from) {
            second.set(t.id, { start: t.start, end: t.end });
          }
        }
        if (pending.size) throw new Error();
        if ("missing" in raw && Array.isArray(raw.missing) && raw.missing.length)
          warnings.push("누락 가능성이 있는 발화가 있어요. 원음을 확인하세요.");
      } catch {
        second.clear();
        warnings.push("2차 검증 실패");
      }
    const items = lines.map(({ id: i, text }) => {
      const { start, end } = sentences[i];
      const same = (s: { text: string }) => normalize(s.text) === normalize(text);
      const matches = first.filter(same);
      const one = normalize(text) && matches.length === 1 && lines.filter(same).length === 1 ? matches[0] : null;
      return {
        index: i,
        source: fingerprint(rows[i]),
        text,
        current: { start, end },
        original: { start: rows[i].start, end: rows[i].end },
        first: one ? { start: one.start, end: one.end } : null,
        second: second.get(i) ?? null,
      };
    });
    return { items, warnings, usage, revision, firstMs, secondMs: Date.now() - started - firstMs };
  } catch {
    return { error: "관리자 권한과 자막 저장소 설정을 확인하세요.", usage };
  }
}

export async function saveTiming(id: string, revision: string | null, selected: Patch[]) {
  try {
    const { rows, duration, patches, revision: actual } = await context(id);
    if (actual !== revision) return "다른 변경이 저장됐어요. 다시 분석하세요.";
    if (!Array.isArray(selected) || !selected.length || selected.length > rows.length) return "선택을 확인하세요.";
    const changes = new Map(patches.map((p) => [p.index, p]));
    const seen = new Set<number>();
    for (const p of selected) {
      const { index, start, end, source } = p;
      const row = rows[index];
      if (!Number.isInteger(index) || !row || seen.has(index) || fingerprint(row) !== source)
        return "자막이 바뀌었어요. 다시 분석하세요.";
      seen.add(index);
      if (row.start === start && row.end === end) changes.delete(index);
      else changes.set(index, { index, start, end, source });
    }
    const next = [...changes.values()];
    try {
      mergeTiming(rows, next, duration);
    } catch {
      return "시간이 겹치거나 영상 범위를 벗어나요. 인접 문장도 확인하세요.";
    }
    const db = await createClient();
    const table = db.from("timing_overrides");
    const write =
      actual === null
        ? table.insert({ video_id: id, patches: next })
        : table.update({ patches: next, revision: randomUUID() }).eq("video_id", id).eq("revision", actual);
    const result = await write.select("revision").single();
    if (result.error || !result.data) return "저장하지 못했어요. 권한이나 다른 변경을 확인하세요.";
    revalidatePath(`/videos/${id}/practice`);
    return null;
  } catch {
    return "관리자 권한과 자막 저장소 설정을 확인하세요.";
  }
}
