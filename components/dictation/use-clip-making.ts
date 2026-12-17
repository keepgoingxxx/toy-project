"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

import { requestClip } from "@/app/videos/actions";
import type { ClipFailure, PendingClip } from "@/lib/practice/catalog";

const POLL_MS = 3000;

export const FAILURE: Record<ClipFailure, string> = {
  quota: "오늘 AI 사용량을 다 썼어요. 내일 다시 시도해 주세요.",
  error: "잠시 뒤 다시 시도해 주세요.",
};

/**
 * Keeps the next clip of a user-added video coming. While it is being made the
 * server-rendered page is refreshed so new sentences arrive without a reload.
 * When `wanted` and nobody has asked for it yet, a signed-in user asks for it,
 * once per clip.
 */
export function useClipMaking(videoId: string, pending: PendingClip | null, signedIn: boolean, wanted: boolean) {
  const router = useRouter();
  const asked = useRef(new Set<number>());

  const making = pending?.status === "making";
  useEffect(() => {
    if (!making) return;
    const timer = setInterval(() => router.refresh(), POLL_MS);
    return () => clearInterval(timer);
  }, [making, router]);

  const idx = pending?.status === "none" ? pending.idx : null;
  useEffect(() => {
    if (idx === null || !wanted || !signedIn || asked.current.has(idx)) return;
    asked.current.add(idx);
    void requestClip(videoId, idx).then(() => router.refresh());
  }, [idx, wanted, signedIn, videoId, router]);

  /** Asks for a failed or stalled clip again. */
  const retry = async () => {
    if (pending) await requestClip(videoId, pending.idx);
  };
  return { retry };
}
