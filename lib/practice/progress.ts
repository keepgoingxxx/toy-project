// Progress lives only on this device (localStorage); no sign-in is involved.

export type SentenceResult = { correct: boolean; missed: number[]; hint: boolean; revealed: boolean };
/**
 * `pos` is the index of the next sentence to practice. `at` is where in the
 * video that is, in seconds; it shows progress while the sentence count is unknown.
 */
export type Progress = { pos: number; results: (SentenceResult | null)[]; at?: number };
export type ProgressStatus = "new" | "doing" | "done";

/**
 * Progress is checked against the video's sentence count: a changed caption file
 * means saved positions no longer line up. AI-made videos pass `null` instead,
 * because their sentences only grow as clips are added and never move.
 */
export type SentenceCount = number | null;

type Stored = Progress & { sentenceCount: SentenceCount };

const key = (videoId: string) => `dictation-progress:${videoId}`;
const CHANGE = "dictation-progress-change";

/** Raw stored value; a string so React can compare snapshots cheaply. */
export const storedProgress = (videoId: string) => localStorage.getItem(key(videoId));

export function subscribeProgress(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(CHANGE, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(CHANGE, onChange);
  };
}
const empty = (): Progress => ({ pos: 0, results: [] });

export function readProgress(videoId: string, sentenceCount: SentenceCount): Progress {
  try {
    const stored = JSON.parse(localStorage.getItem(key(videoId)) ?? "null") as Stored | null;
    // A changed caption file means the saved sentence positions no longer line up.
    if (!stored || stored.sentenceCount !== sentenceCount || !Array.isArray(stored.results)) return empty();
    const pos = Math.max(0, stored.pos);
    return {
      pos: sentenceCount === null ? pos : Math.min(pos, sentenceCount),
      results: stored.results,
      ...(typeof stored.at === "number" ? { at: stored.at } : {}),
    };
  } catch {
    return empty();
  }
}

function write(videoId: string, sentenceCount: SentenceCount, progress: Progress): Progress {
  const stored: Stored = { ...progress, sentenceCount };
  localStorage.setItem(key(videoId), JSON.stringify(stored));
  window.dispatchEvent(new Event(CHANGE));
  return progress;
}

/** `endSec` is where the checked sentence ends in the video. */
export function saveResult(
  videoId: string,
  sentenceCount: SentenceCount,
  index: number,
  result: SentenceResult,
  endSec?: number,
): Progress {
  const { pos, results, at } = readProgress(videoId, sentenceCount);
  const next = Array.from({ length: Math.max(results.length, index + 1) }, (_, i) => results[i] ?? null);
  next[index] = result;
  // Going back to an earlier sentence must not move where the user continues from.
  const moved = index + 1 > pos;
  const nextAt = moved ? endSec : at;
  return write(videoId, sentenceCount, {
    pos: moved ? index + 1 : pos,
    results: next,
    ...(nextAt === undefined ? {} : { at: nextAt }),
  });
}

/** Back to sentence 1; earlier results stay until each sentence is checked again. */
export function restartProgress(videoId: string, sentenceCount: SentenceCount): Progress {
  const { results } = readProgress(videoId, sentenceCount);
  return write(videoId, sentenceCount, { pos: 0, results });
}

/** `sentenceCount` is the final count; pass Infinity while a video is still being made. */
export function progressStatus(progress: Progress, sentenceCount: number): ProgressStatus {
  if (progress.pos === 0) return "new";
  return progress.pos >= sentenceCount ? "done" : "doing";
}

/** Sentences answered right, with or without a hint. */
export function correctCount(progress: Progress): number {
  return progress.results.filter((r) => r?.correct).length;
}
