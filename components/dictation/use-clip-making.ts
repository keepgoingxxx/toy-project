"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

import { requestClip } from "@/app/videos/actions";
import type { ClipFailure, PendingClip } from "@/lib/practice/catalog";
import { createClient } from "@/lib/supabase/client";
import { STALL_MS } from "@/lib/transcription/timing";

const POLL_MS = 3000;
const REQUEST_TIMEOUT_MS = 20_000;

export const FAILURE: Record<ClipFailure, string> = {
  quota: "오늘 AI 사용량을 다 썼어요. 내일 다시 시도해 주세요.",
  error: "잠시 뒤 다시 시도해 주세요.",
};

type RequestState = { key: string; status: "sending" | "blocked" | "login" | "error" | "sent" };

export function useClipMaking(videoId: string, pending: PendingClip | null, signedIn: boolean, wanted: boolean) {
  const router = useRouter();
  const idx = pending?.idx;
  const key = `${videoId}:${idx}:${pending?.status}`;
  const [request, setRequest] = useState<RequestState | null>(null);
  const status = request?.key === key ? request.status : undefined;
  const active = useRef<string | null>(null);

  const retry = useCallback(async () => {
    if (idx === undefined || active.current === key) return;
    active.current = key;
    setRequest({ key, status: "sending" });
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      // The action only claims a clip. Gemini runs after the response.
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("구간 요청 시간 초과")), REQUEST_TIMEOUT_MS);
      });
      const result = await Promise.race([requestClip(videoId, idx), timeout]);
      if (active.current !== key) return;
      setRequest({ key, status: result.error ?? "sent" });
      if (!result.error) router.refresh();
    } catch {
      if (active.current === key) setRequest({ key, status: "error" });
    } finally {
      clearTimeout(timer);
      if (active.current === key) active.current = null;
    }
  }, [idx, key, router, videoId]);

  useEffect(() => {
    if (pending?.status !== "none" || !wanted || !signedIn || status) return;
    // Defer until after the current render, including strict mode's effect replay.
    const timer = setTimeout(() => void retry(), 0);
    return () => clearTimeout(timer);
  }, [pending?.status, wanted, signedIn, status, retry]);

  // A sent request should normally leave "none" on refresh. Allow recovery
  // even if that refresh was lost and the page still has the old props.
  useEffect(() => {
    if (status !== "sent" || pending?.status === "making") return;
    const timer = setTimeout(() => setRequest({ key, status: "error" }), REQUEST_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [key, pending?.status, status]);

  const making = wanted && pending?.status === "making";
  useEffect(() => {
    if (!making || idx === undefined || status === "error" || status === "sending" || status === "blocked" || status === "login") return;
    let disposed = false;
    let timer: ReturnType<typeof setTimeout>;
    let failures = 0;
    const client = createClient();
    const poll = async () => {
      if (disposed) return;
      if (document.visibilityState !== "hidden") {
        try {
          const { data, error } = await client.from("user_video_clips")
            .select("status, updated_at").eq("video_id", videoId).eq("idx", idx)
            .abortSignal(AbortSignal.timeout(10_000)).maybeSingle();
          if (disposed) return;
          if (error) throw error;
          failures = 0;
          if (data?.status !== "making" || Date.now() - Date.parse(data.updated_at) > STALL_MS) {
            router.refresh();
            // If refresh is lost, do not leave a permanently stalled screen.
            timer = setTimeout(() => setRequest({ key, status: "error" }), REQUEST_TIMEOUT_MS);
            return;
          }
        } catch {
          if (disposed) return;
          if (++failures >= 3) {
            setRequest({ key, status: "error" });
            return;
          }
        }
      }
      timer = setTimeout(poll, POLL_MS);
    };
    timer = setTimeout(poll, POLL_MS);
    return () => {
      disposed = true;
      clearTimeout(timer);
    };
  }, [making, idx, videoId, router, key, status]);

  return { retry, retrying: status === "sending", login: status === "login", blocked: status === "blocked", failed: status === "error" || status === "blocked" };
}
