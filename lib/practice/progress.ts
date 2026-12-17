// Progress lives only on this device (localStorage); no sign-in is involved.

export type SentenceResult = { correct: boolean; missed: number[]; hint: boolean; revealed: boolean };
/** `pos` is the index of the next sentence to practice. */
export type Progress = { pos: number; results: (SentenceResult | null)[] };
export type ProgressStatus = "new" | "doing" | "done";

type Stored = Progress & { sentenceCount: number };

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

export function readProgress(videoId: string, sentenceCount: number): Progress {
  try {
    const stored = JSON.parse(localStorage.getItem(key(videoId)) ?? "null") as Stored | null;
    // A changed caption file means the saved sentence positions no longer line up.
    if (!stored || stored.sentenceCount !== sentenceCount || !Array.isArray(stored.results)) return empty();
    return { pos: Math.min(Math.max(0, stored.pos), sentenceCount), results: stored.results };
  } catch {
    return empty();
  }
}

function write(videoId: string, sentenceCount: number, progress: Progress): Progress {
  const stored: Stored = { ...progress, sentenceCount };
  localStorage.setItem(key(videoId), JSON.stringify(stored));
  window.dispatchEvent(new Event(CHANGE));
  return progress;
}

export function saveResult(videoId: string, sentenceCount: number, index: number, result: SentenceResult): Progress {
  const { pos, results } = readProgress(videoId, sentenceCount);
  const next = Array.from({ length: Math.max(results.length, index + 1) }, (_, i) => results[i] ?? null);
  next[index] = result;
  // Going back to an earlier sentence must not move where the user continues from.
  return write(videoId, sentenceCount, { pos: Math.max(pos, index + 1), results: next });
}

/** Back to sentence 1; earlier results stay until each sentence is checked again. */
export function restartProgress(videoId: string, sentenceCount: number): Progress {
  return write(videoId, sentenceCount, { ...readProgress(videoId, sentenceCount), pos: 0 });
}

export function progressStatus(progress: Progress, sentenceCount: number): ProgressStatus {
  if (progress.pos === 0) return "new";
  return progress.pos >= sentenceCount ? "done" : "doing";
}

/** Sentences answered right, with or without a hint. */
export function correctCount(progress: Progress): number {
  return progress.results.filter((r) => r?.correct).length;
}
