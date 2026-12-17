"use client";

import { useMemo, useSyncExternalStore } from "react";

import { type Progress, readProgress, storedProgress, subscribeProgress } from "@/lib/practice/progress";

/** Progress saved on this device, or null until the browser has read it. */
export function useProgress(videoId: string, sentenceCount: number): Progress | null {
  const raw = useSyncExternalStore(
    subscribeProgress,
    () => storedProgress(videoId) ?? "",
    () => null,
  );
  // `raw` only signals a change; readProgress owns parsing and validation.
  return useMemo(() => (raw === null ? null : readProgress(videoId, sentenceCount)), [raw, videoId, sentenceCount]);
}
