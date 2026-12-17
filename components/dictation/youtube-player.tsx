"use client";

import { type Ref, useEffect, useImperativeHandle, useRef } from "react";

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
  apiPromise ??= new Promise((resolve) => {
    const previous = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      previous?.();
      resolve(window.YT!);
    };
    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    document.head.append(script);
  });
  return apiPromise;
}

export type PlayerHandle = {
  /** Plays [start, end) once at the given speed, then pauses. */
  playSegment(start: number, end: number, rate: number): void;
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
  const pending = useRef<[number, number, number] | null>(null);
  // A segment whose playback the browser blocked; a tap on the player plays it.
  const blockedEnd = useRef<number | null>(null);
  const callbacks = useRef({ onReady, onSegmentPlayingChange, onBlocked, onPlay, onUnavailable });
  useEffect(() => {
    callbacks.current = { onReady, onSegmentPlayingChange, onBlocked, onPlay, onUnavailable };
  });

  const endSegment = () => {
    if (segmentEnd.current === null) return;
    segmentEnd.current = null;
    callbacks.current.onSegmentPlayingChange?.(false);
  };

  const playSegment = (start: number, end: number, rate: number) => {
    const player = playerRef.current;
    if (!player) {
      pending.current = [start, end, rate];
      return;
    }
    segmentEnd.current = end;
    blockedEnd.current = null;
    player.setPlaybackRate(rate);
    player.seekTo(start, true);
    player.playVideo();
  };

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
    const el = document.createElement("div");
    hostRef.current?.append(el);

    loadApi().then((YT) => {
      if (cancelled) return;
      const player = new YT.Player(el, {
        videoId,
        width: "100%",
        height: "100%",
        playerVars: { playsinline: 1, rel: 0, iv_load_policy: 3, origin: window.location.origin },
        events: {
          onReady: () => {
            playerRef.current = player;
            callbacks.current.onReady?.();
            const next = pending.current;
            pending.current = null;
            if (next) playSegment(...next);
          },
          onStateChange: ({ data }) => {
            if (data === PLAYING) {
              if (blockedEnd.current !== null) {
                segmentEnd.current = blockedEnd.current;
                blockedEnd.current = null;
              }
              if (segmentEnd.current !== null) callbacks.current.onSegmentPlayingChange?.(true);
              callbacks.current.onPlay?.();
            } else if (data === ENDED || data === PAUSED) {
              // Paused from the player's own controls, or the video ran out.
              endSegment();
            }
          },
          onError: ({ data }) => {
            if (UNAVAILABLE.has(data)) callbacks.current.onUnavailable?.();
          },
          onAutoplayBlocked: () => {
            if (segmentEnd.current !== null) blockedEnd.current = segmentEnd.current;
            endSegment();
            callbacks.current.onBlocked?.();
          },
        },
      });
    });

    const watcher = setInterval(() => {
      const player = playerRef.current;
      if (!player || segmentEnd.current === null) return;
      if (player.getPlayerState() === PLAYING && player.getCurrentTime() >= segmentEnd.current) {
        player.pauseVideo();
        endSegment();
      }
    }, 100);

    return () => {
      cancelled = true;
      clearInterval(watcher);
      playerRef.current?.destroy();
      playerRef.current = null;
      el.remove();
    };
  }, [videoId]);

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
