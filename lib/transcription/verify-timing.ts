import type { PracticeSentence } from "@/lib/practice/material";
import { alignedEdges } from "./word-alignment";
import { clipRange, clipSentences, EDGE_SLACK_SEC } from "./clips";
import { reviewAudio, transcribeClip } from "./gemini";

type Range = ReturnType<typeof clipRange>;
type Line = PracticeSentence;
type Span = { start: number; end: number };
const round = (t: number) => Math.round(t * 1000) / 1000;
const normalize = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

function span(value: unknown, range: Range): Span | null {
  if (!value || typeof value !== "object" || !("start" in value) || !("end" in value)) return null;
  if (typeof value.start !== "number" || typeof value.end !== "number") return null;
  const start = round(value.start), end = round(value.end);
  if (start >= range.from && start >= range.at - EDGE_SLACK_SEC && start < range.until + EDGE_SLACK_SEC &&
      end <= range.to && end - start >= 0.12) return { start, end };
  return null;
}

function oddRate(line: Line) {
  const rate = line.text.split(/\s+/).length / (line.end - line.start);
  return rate < 0.65 || rate > 6;
}

const distance = (a: Span, b: Span) => Math.max(Math.abs(a.start - b.start), Math.abs(a.end - b.end));
const LARGE_CHANGE = 0.75;
const AGREEMENT = 0.25;

// 시각만 교체한다. 일부 문장이 거부되면 원래 시각으로 돌아간 이웃과 다시 비교한다.
function reconcile(rows: Line[], ids: number[], reply: unknown, range: Range, confirm?: Map<number, Span>) {
  if (!reply || typeof reply !== "object" || !("timings" in reply) ||
      !Array.isArray(reply.timings) || reply.timings.length !== ids.length) return null;
  const next = rows.slice();
  const uncertain = new Set<number>();
  const changes = new Map<number, Span>();
  const pending = new Set(ids);
  for (const t of reply.timings) {
    if (!t || !pending.delete(t.id)) return null;
    const id: number = t.id;
    const row = rows[id];
    const edges = alignedEdges(row.text, t.wordEdges, t.start, t.end);
    const timing = edges ? span({ start: edges[0], end: edges.at(-1) }, range)
      : t.wordEdges === undefined ? span(t, range) : null;
    if (t.matched !== true || !timing || oddRate({ ...row, ...timing }) ||
        distance(row, timing) > 3) {
      uncertain.add(id);
      continue;
    }
    // 큰 이동은 원본을 유지한 채, 좁은 구간을 다시 듣고 양쪽 경계가 일치할 때만 반영한다.
    const candidate = confirm?.get(id);
    if (candidate ? distance(candidate, timing) > AGREEMENT : distance(row, timing) >= LARGE_CHANGE) {
      changes.set(id, timing);
      uncertain.add(id);
      continue;
    }
    next[id] = { ...row, ...timing, ...(edges ? { wordEdges: edges } : {}) };
    if (!edges) delete next[id].wordEdges;
  }
  for (let i = 1; i < next.length; i++) {
    if (next[i - 1].end <= next[i].start) continue;
    if (next[i - 1] === rows[i - 1] && next[i] === rows[i]) continue;
    next[i - 1] = rows[i - 1];
    next[i] = rows[i];
    uncertain.add(i - 1);
    uncertain.add(i);
    i = Math.max(0, i - 2);
  }
  const missing = "missing" in reply && Array.isArray(reply.missing) ? reply.missing[0] : null;
  return { next, uncertain, missing, changes };
}

function focus(range: Range, start: number, end: number) {
  return { ...range, from: Math.max(range.from, Math.floor(start - 3)), to: Math.min(range.to, Math.ceil(end + 3)) };
}

// 새 문장은 두 번 독립적으로 같은 말을 들었고 기존 문장 사이의 빈 구간에 들어갈 때만 허용한다.
async function fillGap(videoId: string, idx: number, duration: number, rows: Line[], range: Range,
  missing: unknown, deadline: number) {
  const gap = span(missing, range);
  if (!gap || !missing || typeof missing !== "object" || !("text" in missing) ||
      typeof missing.text !== "string" || gap.end - gap.start > 15 ||
      gap.start < range.at || gap.start >= range.until) return null;
  const at = rows.findIndex((r) => r.start >= gap.end);
  if (at < 1 || rows[at - 1].end > gap.start) return null;
  const words = normalize(missing.text);
  if (!words || rows.some((r) => normalize(r.text).includes(words))) return null;
  const window = focus(range, gap.start, gap.end);
  const answer = await transcribeClip(videoId, {
    ...window, at: Math.max(range.at, rows[at - 1].end), until: Math.min(range.until, rows[at].start),
  }, deadline, true);
  const matches = clipSentences(answer, idx, duration).filter((r) =>
    normalize(r.text) === words && !oddRate(r) && r.start >= rows[at - 1].end && r.end <= rows[at].start &&
    Math.abs(r.start - gap.start) <= 0.5 && Math.abs(r.end - gap.end) <= 0.5);
  if (matches.length !== 1) return rows;
  return [...rows.slice(0, at), matches[0], ...rows.slice(at)];
}

export async function verifyTiming(videoId: string, idx: number, duration: number, draft: Line[], deadline: number) {
  if (!draft.length || deadline - Date.now() < 4000 || process.env.GEMINI_TIMING_REVIEW === "off") return draft;
  const range = clipRange(idx, duration);
  const budget = Math.min(deadline, Date.now() + (idx === 0 ? 12000 : 25000));
  const check = async (rows: Line[], ids: number[], window: Range, confirm?: Map<number, Span>) => {
    const lines = ids.map((id) => ({ id, text: rows[id].text }));
    return reconcile(rows, ids, await reviewAudio(videoId, window, lines, budget), window, confirm);
  };
  let best = draft;
  try {
    const reviewed = await check(draft, draft.map((_, i) => i), range);
    if (!reviewed) return draft;
    best = reviewed.next;
    if (budget - Date.now() < 4000) return best;
    if (reviewed.changes.size) {
      // 한 번의 추가 요청으로 인접한 문장들을 함께 검증한다. 원본과 후보 시각을 모두 포함한다.
      const ids: number[] = [];
      let from = Infinity, to = -Infinity;
      const first = Math.min(...reviewed.changes.keys());
      for (let i = first; i < draft.length; i++) {
        const candidate = reviewed.changes.get(i);
        if (!candidate) break;
        const start = Math.min(from, draft[i].start, candidate.start);
        const end = Math.max(to, draft[i].end, candidate.end);
        const window = focus(range, start, end);
        if (window.to - window.from > 25) break;
        ids.push(i);
        from = start;
        to = end;
      }
      if (!ids.length) return best;
      return (await check(best, ids, focus(range, from, to), reviewed.changes))?.next ?? best;
    }
    const filled = await fillGap(videoId, idx, duration, best, range, reviewed.missing, budget);
    if (filled) return filled;
    // 추가 요청은 한 번만 허용한다. 겹침, 비정상 발화 속도, 미확인 순으로 처리한다.
    const overlap = best.findIndex((r, i) => i > 0 && r.start < best[i - 1].end);
    const rate = best.findIndex(oddRate);
    const target = overlap > 0 ? overlap : rate >= 0 ? rate : reviewed.uncertain.values().next().value;
    if (target === undefined) return best;
    const ids = overlap > 0 ? [target - 1, target] : [target];
    const window = focus(range, best[ids[0]].start, Math.max(...ids.map((i) => best[i].end)));
    if (window.to - window.from > 25) return best;
    return (await check(best, ids, window))?.next ?? best;
  } catch {
    // 선택 검증의 할당량·시간 초과·응답 오류는 기존 자막의 저장을 막지 않는다.
    return best;
  }
}
