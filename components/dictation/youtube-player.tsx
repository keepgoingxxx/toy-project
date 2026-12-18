"use client";

import { type Ref, useCallback, useEffect, useImperativeHandle, useRef } from "react";

import { cn } from "@/lib/utils";

// Minimal surface of the YouTube IFrame Player API that this app uses.
type YTPlayer = {
  playVideo(): void;
  pauseVideo(): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  setPlaybackRate(rate: number): void;
  getCurrentTime(): number;
  getPlayerState(): number;
  getDuration(): number;
  destroy(): void;
};
type YTNamespace = {
  Player: new (
    el: HTMLElement,
    options: {
      videoId: string;
      width: string;
      height: string;
      playerVars: Record<string, string | number>;
      events: {
        onReady: () => void;
        onStateChange?: (e: { data: number }) => void;
        onError: (e: { data: number }) => void;
        onAutoplayBlocked?: () => void;
      };
    },
  ) => YTPlayer;
};
declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

const ENDED = 0;
const PLAYING = 1;
const PAUSED = 2;
// Removed, private, or embedding disabled.
const UNAVAILABLE = new Set([2, 5, 100, 101, 150, 153]);

let apiPromise: Promise<YTNamespace> | null = null;
export function loadApi(): Promise<YTNamespace> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  apiPromise ??= new Promise((resolve, reject) => {
    const previous = window.onYouTubeIframeAPIReady;
    const script = document.createElement("script");
    const cleanup = () => {
      clearTimeout(timeout);
      script.onerror = null;
      if (window.onYouTubeIframeAPIReady === ready) window.onYouTubeIframeAPIReady = previous;
    };
    const fail = () => {
      cleanup();
      script.remove();
      apiPromise = null;
      reject(new Error("YouTube 플레이어를 불러오지 못했습니다."));
    };
    const ready = () => {
      if (!window.YT?.Player) return fail();
      cleanup();
      resolve(window.YT);
      previous?.();
    };
    const timeout = setTimeout(fail, 15_000);
    window.onYouTubeIframeAPIReady = ready;
    script.onerror = fail;
    script.src = "https://www.youtube.com/iframe_api";
    document.head.append(script);
  });
  return apiPromise;
}

export type PlayerHandle = {
  /** Plays [start, end) at the given speed, then pauses. */
  playSegment(start: number, end: number, rate: number, repeats?: number): void;
  stop(): void;
};

type Props = {
  videoId: string;
  ref?: Ref<PlayerHandle>;
  className?: string;
  onReady?: () => void;
  /** True while a requested segment is actually playing. */
  onSegmentPlayingChange?: (playing: boolean) => void;
  /** The browser refused to start playback without a tap on the player. */
  onBlocked?: () => void;
  /** Playback started, including from a direct tap on the player. */
  onPlay?: () => void;
  onUnavailable?: () => void;
};

export function YouTubePlayer({
  videoId,
  ref,
  className,
  onReady,
  onSegmentPlayingChange,
  onBlocked,
  onPlay,
  onUnavailable,
}: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YTPlayer | null>(null);
  const segmentEnd = useRef<number | null>(null);
  // seekTo 직후에는 이전 재생 시각과 PAUSED 이벤트가 잠시 남을 수 있다.
  const seek = useRef<{ until: number; start: number; backward: boolean } | null>(null);
  const loop = useRef({ start: 0, remaining: 0 });
  const pending = useRef<[number, number, number, number] | null>(null);
  // A segment whose playback the browser blocked; a tap on the player plays it.
  const blockedEnd = useRef<number | null>(null);
  const callbacks = useRef({ onReady, onSegmentPlayingChange, onBlocked, onPlay, onUnavailable });
  useEffect(() => {
    callbacks.current = { onReady, onSegmentPlayingChange, onBlocked, onPlay, onUnavailable };
  });

  const watcher = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  const stopWatching = useCallback(() => {
    clearInterval(watcher.current);
    watcher.current = undefined;
  }, []);
  const endSegment = useCallback(() => {
    stopWatching();
    seek.current = null;
    if (segmentEnd.current === null) return;
    segmentEnd.current = null;
    callbacks.current.onSegmentPlayingChange?.(false);
  }, [stopWatching]);

  const replay = useCallback(() => {
    const player = playerRef.current;
    if (!player || segmentEnd.current === null || loop.current.remaining <= 0) return false;
    loop.current.remaining--;
    seek.current = { start: loop.current.start, backward: true, until: performance.now() + 1200 };
    player.seekTo(loop.current.start, true);
    player.playVideo();
    return true;
  }, []);

  const watchSegment = useCallback(() => {
    watcher.current ??= setInterval(() => {
      const player = playerRef.current;
      if (!player || segmentEnd.current === null) return;
      const state = player.getPlayerState();
      if (state !== PLAYING) {
        if (seek.current && performance.now() >= seek.current.until && (state === PAUSED || state === ENDED)) {
          endSegment();
        }
        return;
      }
      const time = player.getCurrentTime();
      if (seek.current) {
        // 이동 직후 이전 위치와 일시정지 이벤트가 순서 없이 도착할 수 있다.
        if ((time < seek.current.start - 0.05 || (seek.current.backward && time >= segmentEnd.current)) &&
            performance.now() < seek.current.until) return;
        seek.current = null;
      }
      if (time >= segmentEnd.current) {
        if (replay()) return;
        player.pauseVideo();
        endSegment();
      }
    }, 30);
  }, [endSegment, replay]);

  const playSegment = useCallback((start: number, end: number, rate: number, repeats = 1) => {
    const player = playerRef.current;
    if (!player) {
      pending.current = [start, end, rate, repeats];
      return;
    }
    stopWatching();
    seek.current = { start, backward: player.getCurrentTime() >= end, until: performance.now() + 1200 };
    loop.current = { start, remaining: repeats - 1 };
    segmentEnd.current = end;
    blockedEnd.current = null;
    player.setPlaybackRate(rate);
    player.seekTo(start, true);
    player.playVideo();
    watchSegment();
  }, [stopWatching, watchSegment]);

  useImperativeHandle(ref, () => ({
    playSegment,
    stop() {
      pending.current = null;
      blockedEnd.current = null;
      if (segmentEnd.current !== null) playerRef.current?.pauseVideo();
      endSegment();
    },
  }));

  useEffect(() => {
    let cancelled = false;
    let instance: YTPlayer | undefined;
    const el = document.createElement("div");
    hostRef.current?.append(el);

    loadApi().then((YT) => {
      if (cancelled) return;
      instance = new YT.Player(el, {
        videoId,
        width: "100%",
        height: "100%",
        playerVars: { playsinline: 1, rel: 0, iv_load_policy: 3, origin: window.location.origin },
        events: {
          onReady: () => {
            if (cancelled || !instance) return;
            playerRef.current = instance;
            callbacks.current.onReady?.();
            const next = pending.current;
            pending.current = null;
            if (next) playSegment(...next);
          },
          onStateChange: ({ data }) => {
            if (cancelled) return;
            if (data === PLAYING) {
              if (blockedEnd.current !== null) {
                segmentEnd.current = blockedEnd.current;
                blockedEnd.current = null;
              }
              if (segmentEnd.current !== null) {
                watchSegment();
                callbacks.current.onSegmentPlayingChange?.(true);
              }
              callbacks.current.onPlay?.();
            } else if (data === ENDED || data === PAUSED) {
              if (seek.current && performance.now() < seek.current.until) return;
              if (data === ENDED && replay()) return;
              // Paused from the player's own controls, or the video ran out.
              endSegment();
            }
          },
          onError: ({ data }) => {
            if (cancelled) return;
            endSegment();
            if (UNAVAILABLE.has(data)) callbacks.current.onUnavailable?.();
          },
          onAutoplayBlocked: () => {
            if (cancelled) return;
            if (segmentEnd.current !== null) blockedEnd.current = segmentEnd.current;
            endSegment();
            callbacks.current.onBlocked?.();
          },
        },
      });
    }).catch(() => {
      if (!cancelled) callbacks.current.onUnavailable?.();
    });

    return () => {
      cancelled = true;
      stopWatching();
      seek.current = null;
      instance?.destroy();
      pending.current = null;
      blockedEnd.current = null;
      segmentEnd.current = null;
      playerRef.current = null;
      el.remove();
    };
  }, [videoId, stopWatching, endSegment, watchSegment, playSegment, replay]);

  return (
    <div
      className={cn(
        // Always visible and never covered; at least 200x200 (YouTube policy).
        // On phones it runs edge to edge so the 16:9 frame clears 200px in height.
        "relative aspect-video min-h-[200px] min-w-[200px] shrink-0 overflow-hidden rounded-2xl bg-black",
        "max-[480px]:-mx-4 max-[480px]:rounded-none",
        "[&_iframe]:absolute [&_iframe]:inset-0 [&_iframe]:size-full",
        className,
      )}
    >
      <div ref={hostRef} className="absolute inset-0" />
    </div>
  );
}
