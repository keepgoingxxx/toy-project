import type { Meanings, PracticeSentence } from "@/lib/practice/material";

/** The server never transcribes past this point, whatever the browser reported. */
export const MAX_DURATION_SEC = 600;
/** Seconds per Gemini request; short clips keep timestamps tight and skip on-screen text. */
export const CLIP_SEC = 60;
/** The first clip is short so practice can start sooner; later clips are one minute each. */
export const FIRST_CLIP_SEC = 20;
/** Seconds heard before the clip, so its first sentence has context. */
export const LEAD_SEC = 5;
/** Seconds heard after the clip, so a sentence that starts inside it can be finished. */
export const TAIL_SEC = 10;
/** Timestamps are rough; a sentence this close to an edge may belong to either clip. */
export const EDGE_SLACK_SEC = 2;

/** Where clip `index` starts and ends on the video timeline: 0–20s, then one minute each. */
export const clipStartSec = (index: number) => (index === 0 ? 0 : FIRST_CLIP_SEC + (index - 1) * CLIP_SEC);
export const clipEndSec = (index: number) => FIRST_CLIP_SEC + index * CLIP_SEC;

export function clipCount(durationSec: number) {
  const end = Math.min(durationSec, MAX_DURATION_SEC);
  return 1 + Math.ceil(Math.max(0, end - FIRST_CLIP_SEC) / CLIP_SEC);
}

/** The part of the video sent for clip `index`. */
export function clipRange(index: number, durationSec: number) {
  const at = clipStartSec(index);
  const end = Math.min(durationSec, MAX_DURATION_SEC);
  const until = Math.min(end, clipEndSec(index));
  return { at, until, from: Math.max(0, at - LEAD_SEC), to: Math.min(end, until + TAIL_SEC) };
}

/** What Gemini returns for one clip: sentences as tokens, each with its in-context meaning. */
export type ClipAnswer = {
  sentences: {
    start: number;
    end: number;
    ko: string;
    words: { w: string; m: string }[];
    phrases: { words: number[]; meaning: string }[];
  }[];
};

const SOUND = /^[[(].*[\])]$/;

/** One answered sentence as practice material, or null when nothing spoken is left. */
function toSentence(s: ClipAnswer["sentences"][number]): PracticeSentence | null {
  // A token must be one word for meanings to line up with `text.split(" ")`.
  const tokens = s.words.flatMap(({ w, m }) =>
    w
      .trim()
      .split(/\s+/)
      .filter((part) => part && !SOUND.test(part))
      .map((part) => ({ w: part, m: m.trim() })),
  );
  if (tokens.length === 0) return null;
  const n = tokens.length;
  const covered = new Set<number>();
  const ph: Meanings["ph"] = [];
  // Phrase word numbers refer to the answer's tokens; they only line up if none was split or dropped.
  const aligned = n === s.words.length && s.words.every((t, i) => t.w.trim() === tokens[i].w);
  for (const p of aligned ? s.phrases : []) {
    const idx = [...new Set(p.words)].filter((i) => i >= 0 && i < n && !covered.has(i)).sort((a, b) => a - b);
    if (idx.length < 2 || !p.meaning.trim()) continue;
    idx.forEach((i) => covered.add(i));
    ph.push([idx, p.meaning.trim()]);
  }
  const g = tokens.map((t, i) => (covered.has(i) || !t.m ? null : t.m));
  return { text: tokens.map((t) => t.w).join(" "), start: s.start, end: s.end, meanings: { g, ph }, ko: s.ko.trim() };
}

const round = (t: number) => Math.round(t * 1000) / 1000;

/**
 * Turns one clip's answer into practice sentences on the video timeline,
 * keeping only those that start inside the clip (with a little slack at the edges).
 */
export function clipSentences(answer: ClipAnswer, index: number, durationSec: number): PracticeSentence[] {
  const { at, until, from, to } = clipRange(index, durationSec);
  const raw = (answer.sentences ?? []).filter((s) =>
    Number.isFinite(s.start) && Number.isFinite(s.end) && s.end > s.start,
  );
  // 한 문장의 잘못된 종료 시각 때문에 구간 전체를 버리지 않는다.
  // 두 기준이 모두 가능하면 요청한 영상 기준을 우선한다.
  const fits = (offset: number) => raw.filter((s) =>
    s.start + offset >= at - EDGE_SLACK_SEC && s.start + offset < until + EDGE_SLACK_SEC &&
    s.end + offset <= to + 1,
  ).length;
  const relative = from > 0 && raw.some((s) => s.start < from - LEAD_SEC) && fits(from) > fits(0);
  return raw
    .map((s) => (relative ? { ...s, start: s.start + from, end: s.end + from } : s))
    .filter((s) => s.end <= to + 1)
    .filter((s) => round(s.start) < to && s.end > 0)
    .filter((s) => s.start >= at - EDGE_SLACK_SEC && s.start < until + EDGE_SLACK_SEC)
    .sort((a, b) => a.start - b.start)
    .map(toSentence)
    .filter((s): s is PracticeSentence => s !== null)
    .map((s) => ({ ...s, start: round(Math.max(0, s.start)), end: round(Math.min(s.end, to)) }))
    .filter((s) => s.start < s.end);
}

const words = (text: string) => text.toLowerCase().replace(/[^a-z0-9' ]/g, "").split(" ").filter(Boolean).join(" ");

/** The same sentence heard by two neighbouring clips, possibly cut differently at the edge. */
function sameSentence(a: PracticeSentence, b: PracticeSentence) {
  // A later repeat (e.g. another "Yes.") is a separate exercise.
  // Exclude unrelated times before normalizing the two sentences.
  if (b.start > a.end + EDGE_SLACK_SEC) return false;
  const x = words(a.text);
  const y = words(b.text);
  return x === y || (Math.min(x.length, y.length) >= 12 && (x.includes(y) || y.includes(x)));
}

/**
 * Joins consecutive clips. A sentence near the boundary that both clips wrote
 * down is kept once, from the earlier clip, so earlier sentence numbers never shift.
 */
export function joinClips(clips: PracticeSentence[][]): PracticeSentence[] {
  const out: PracticeSentence[] = [];
  for (const clip of clips) {
    const tail = out.slice(-2);
    const lastStart = out.at(-1)?.start ?? -Infinity;
    for (const s of clip) {
      if (s.start < lastStart || tail.some((t) => sameSentence(t, s))) continue;
      out.push(s);
    }
  }
  return out;
}
