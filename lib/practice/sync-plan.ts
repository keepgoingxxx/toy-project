import { alignedEdges } from "@/lib/transcription/word-alignment";
import type { PracticeSentence } from "./material";

export type Line = Pick<PracticeSentence, "text" | "start" | "end" | "wordEdges">;
export type Change = { index: number; text: string; edges: number[] };
export type Engine = "gemini-transcribe-1" | "gemini-3.8-flash" | "gemini-3.5-flash-lite";
export type WindowPlan = { from: number; to: number; ids: number[] };
export type Snapshot = { lines: Line[]; revision: number; undo: boolean; available: boolean };
export function windows(lines: Line[], duration: number, audio: boolean) {
  const result: WindowPlan[] = [];
  for (const [i, line] of lines.entries()) {
    const from = Math.max(0, Math.floor(line.start) - 2),
      to = Math.min(duration, Math.ceil(line.end) + 2);
    const last = result.at(-1);
    if (to <= from || to - from > (audio ? 28 : 60)) continue;
    if (!last || to - last.from > (audio ? 28 : 60) || last.ids.length >= 18)
      result.push({ from, to, ids: [i] });
    else {
      last.to = Math.max(last.to, to);
      last.ids.push(i);
    }
  }
  return result;
}
export function estimate(model: Engine, seconds: number, words: number, calls: number, now = Date.now()) {
  if (model === "gemini-transcribe-1") return (seconds / 60) * 0.0032;
  const [input, output] =
    model === "gemini-3.5-flash-lite" ? [0.3, 2.5] : now < Date.UTC(2027, 0, 1) ? [0.75, 3.75] : [1.5, 7.5];
  return ((seconds * 300 + words * 2 + calls * 300) * input + (words * 15 + calls * 250) * output) / 1e6;
}
export function candidate(line: Line, index: number, values: unknown, duration: number): Change | null {
  if (!Array.isArray(values) || !values.length) return null;
  const a = values[0],
    b = values.at(-1);
  const edges = alignedEdges(line.text, values, a, b);
  if (
    !edges ||
    b > duration ||
    b - a < 0.12 ||
    Math.max(Math.abs(a - line.start), Math.abs(b - line.end)) > 3
  )
    return null;
  return { index, text: line.text, edges };
}
export function overlay<T extends Line>(rows: T[], changes: Change[], duration: number) {
  if (!Array.isArray(changes)) return null;
  const next = rows.slice(),
    seen = new Set<number>();
  for (const change of changes) {
    const i = change?.index,
      line = rows[i];
    if (!Number.isInteger(i) || !line || line.text !== change.text || seen.has(i)) return null;
    const c = candidate(line, i, change.edges, duration);
    if (!c) return null;
    seen.add(i);
    next[i] = { ...line, start: c.edges[0], end: c.edges.at(-1)!, wordEdges: c.edges };
  }
  for (let i = 1; i < next.length; i++) {
    if ((seen.has(i - 1) || seen.has(i)) && next[i - 1].end > next[i].start) return null;
  }
  return next;
}
export function safeChanges(lines: Line[], suggestions: Change[], duration: number) {
  const keep = new Map<number, Change>();
  for (const s of suggestions) {
    if (lines[s.index]?.text !== s.text) continue;
    const c = candidate(lines[s.index], s.index, s.edges, duration);
    if (c) keep.set(c.index, c);
  }
  // Recheck both neighbours after reverting any overlap.
  for (let i = 1; i < lines.length; i++) {
    const left = keep.get(i - 1),
      right = keep.get(i);
    if (!left && !right) continue;
    if ((left?.edges.at(-1) ?? lines[i - 1].end) > (right?.edges[0] ?? lines[i].start)) {
      keep.delete(i - 1);
      keep.delete(i);
      i = Math.max(0, i - 2);
    }
  }
  return [...keep.values()];
}
