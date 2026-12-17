import type { Meanings } from "@/lib/practice/material";
import type { Cue } from "@/lib/practice/srt";

/** The server never transcribes past this point, whatever the browser reported. */
export const MAX_DURATION_SEC = 600;
/** Seconds per Gemini request; short clips keep timestamps tight and skip on-screen text. */
export const CLIP_SEC = 60;
/** Extra seconds on both sides so a cue at a clip edge is heard whole. */
export const OVERLAP_SEC = 5;

export const clipCount = (durationSec: number) => Math.ceil(Math.min(durationSec, MAX_DURATION_SEC) / CLIP_SEC);

/** The part of the video sent for clip `index`, overlap included. */
export function clipRange(index: number, durationSec: number) {
  const at = index * CLIP_SEC;
  const end = Math.min(durationSec, MAX_DURATION_SEC);
  return { at, from: Math.max(0, at - OVERLAP_SEC), to: Math.min(end, at + CLIP_SEC + OVERLAP_SEC) };
}

/**
 * Puts a clip's cues on the video timeline and keeps only the ones that start
 * inside the clip's own minute; the overlap belongs to the neighbouring clips.
 */
export function ownCues(cues: Cue[], index: number, durationSec: number): Cue[] {
  const { at, from, to } = clipRange(index, durationSec);
  // Some answers come back relative to the clip; shift them onto the video timeline.
  const relative =
    from > 0 && cues.length > 0 && cues.every((c) => c.end <= to - from + 1) && cues[0].start < from - OVERLAP_SEC;
  return cues
    .map((c) => (relative ? { ...c, start: c.start + from, end: c.end + from } : c))
    .filter((c) => c.start >= at && c.start < at + CLIP_SEC);
}

const norm = (w: string) => w.toLowerCase().replace(/[^a-z0-9]/g, "");

// Two clips can both transcribe the words spoken around their shared edge.
// When the next clip opens with words the previous cue ended on, keep them once.
function dropRepeatedStart(prev: Cue | undefined, clip: Cue[]): Cue[] {
  const [first, ...rest] = clip;
  if (!prev || !first) return clip;
  const tail = prev.text.split(/\s+/).map(norm);
  const head = first.text.split(/\s+/);
  for (let k = Math.min(tail.length, head.length); k >= 3; k--) {
    if (tail.slice(-k).join(" ") === head.slice(0, k).map(norm).join(" ")) {
      const text = head.slice(k).join(" ");
      return text ? [{ ...first, start: Math.max(first.start, prev.end), text }, ...rest] : rest;
    }
  }
  return clip;
}

/** Joins per-clip cues (already on the video timeline) into one caption track. */
export function mergeClips(clips: Cue[][]): Cue[] {
  return clips.reduce<Cue[]>((all, clip) => [...all, ...dropRepeatedStart(all.at(-1), clip)], []);
}

export type GlossAnswer = {
  index: number;
  phrases: { words: number[]; meaning: string }[];
  words: { word: number; meaning: string }[];
};

/** Turns Gemini's gloss for one sentence into Meanings, dropping out-of-range or overlapping entries. */
export function toMeanings(text: string, answer: GlossAnswer | undefined): Meanings {
  const n = text.split(" ").length;
  const g: (string | null)[] = new Array(n).fill(null);
  const covered = new Set<number>();
  const ph: Meanings["ph"] = [];
  for (const p of answer?.phrases ?? []) {
    const idx = [...new Set(p.words)].filter((i) => i >= 0 && i < n && !covered.has(i)).sort((a, b) => a - b);
    if (idx.length < 2 || !p.meaning.trim()) continue;
    idx.forEach((i) => covered.add(i));
    ph.push([idx, p.meaning.trim()]);
  }
  for (const w of answer?.words ?? []) {
    if (w.word >= 0 && w.word < n && !covered.has(w.word) && w.meaning.trim()) g[w.word] = w.meaning.trim();
  }
  return { g, ph };
}
