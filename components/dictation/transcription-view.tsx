"use client";

import { ChevronLeftIcon, RotateCcwIcon } from "lucide-react";
import Link from "next/link";

import { Button, buttonVariants } from "@/components/ui/button";
import type { VideoSummary } from "@/lib/practice/catalog";
import { formatDuration } from "@/lib/practice/format-duration";
import { cn } from "@/lib/utils";

import { BottomBar, PageColumn } from "./page-shell";
import { FAILURE, useClipMaking } from "./use-clip-making";
import { YouTubePlayer } from "./youtube-player";

/**
 * The watch screen of a user-added video with nothing to practice yet: its
 * first part is being made or failed, or no English speech was found at all.
 */
export function TranscriptionView({ video, signedIn }: { video: VideoSummary; signedIn: boolean }) {
  const pending = video.pending;
  const clip = useClipMaking(video.id, pending, signedIn, true);
  const needsLogin = clip.login || (!signedIn && (clip.failed || pending?.status !== "making"));
  const failed = clip.failed || pending?.status === "failed";
  const noSpeech = video.complete;

  return (
    <PageColumn>
      <Link href="/" className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "-ml-2 self-start")}>
        <ChevronLeftIcon data-icon="inline-start" />
        목록
      </Link>

      <YouTubePlayer videoId={video.id} />

      <div>
        <h1 className="font-heading text-xl leading-snug font-semibold tracking-tight">{video.title}</h1>
        <p className="mt-1 text-[13px] text-muted-foreground">
          {video.channel} · {formatDuration(video.durationSec)}
        </p>
      </div>

      {noSpeech || failed ? (
        <div className="flex flex-col gap-1 rounded-3xl bg-card p-4 shadow-xs ring-1 ring-foreground/8" role="alert">
          <span className="text-[15px] font-semibold">문장을 준비하지 못했어요</span>
          <span className="text-[13px] text-muted-foreground">
            {noSpeech ? "영어로 말하는 부분을 찾지 못했어요." : clip.blocked ? "이 계정은 영상 분석이 중지돼 있어요." : FAILURE[pending?.failure ?? "error"]}
          </span>
        </div>
      ) : (
        <div className="flex flex-col gap-1 rounded-3xl bg-card p-4 shadow-xs ring-1 ring-foreground/8" aria-live="polite">
          <span className="text-[15px] font-semibold">첫 문장을 준비하고 있어요</span>
          <span className="text-[13px] text-muted-foreground">
            {!needsLogin
              ? "곧 연습을 시작할 수 있어요. 그동안 영상을 먼저 보세요."
              : "로그인하면 연습할 문장을 준비할 수 있어요."}
          </span>
        </div>
      )}

      <BottomBar>
        <Link
          href="/"
          className={cn(buttonVariants({ variant: "outline", size: "lg" }), failed && signedIn ? "" : "flex-1")}
        >
          다른 영상 고르기
        </Link>
        {!noSpeech && needsLogin && (
          <Link href={`/auth/login?next=${encodeURIComponent(`/videos/${video.id}`)}`} className={buttonVariants({ size: "lg" })}>
            로그인
          </Link>
        )}
        {failed && signedIn && !needsLogin && !clip.blocked && (
          <Button
            size="lg"
            className="flex-1"
            disabled={clip.retrying}
            onClick={clip.retry}
          >
            <RotateCcwIcon data-icon="inline-start" />
            다시 시도
          </Button>
        )}
      </BottomBar>
    </PageColumn>
  );
}
