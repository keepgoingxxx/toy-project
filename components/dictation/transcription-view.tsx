"use client";

import { ChevronLeftIcon, RotateCcwIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";

import { retryVideo } from "@/app/videos/actions";
import { Button, buttonVariants } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import type { TranscriptionFailure, VideoSummary } from "@/lib/practice/catalog";
import { formatDuration } from "@/lib/practice/videos";
import { cn } from "@/lib/utils";

import { BottomBar, PageColumn } from "./page-shell";
import { YouTubePlayer } from "./youtube-player";

const POLL_MS = 3000;

const FAILURE: Record<TranscriptionFailure, string> = {
  quota: "오늘 AI 사용량을 다 썼어요. 내일 다시 시도해 주세요.",
  no_speech: "영어로 말하는 부분을 찾지 못했어요.",
  error: "잠시 뒤 다시 시도해 주세요.",
};

/** The watch screen of a user-added video whose script is still being made, or failed. */
export function TranscriptionView({ video, signedIn }: { video: VideoSummary; signedIn: boolean }) {
  const router = useRouter();
  const [retrying, startRetry] = useTransition();
  const [needsLogin, setNeedsLogin] = useState(false);
  const making = video.status === "transcribing";

  // The page is rendered on the server; refreshing it picks up progress and,
  // once ready, swaps this view for the normal watch view.
  useEffect(() => {
    if (!making) return;
    const timer = setInterval(() => router.refresh(), POLL_MS);
    return () => clearInterval(timer);
  }, [making, router]);

  const retry = () =>
    startRetry(async () => {
      const result = await retryVideo(video.id);
      if (result.error) setNeedsLogin(true);
      router.refresh();
    });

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

      {making ? (
        <div className="flex flex-col gap-3 rounded-3xl bg-muted p-4" aria-live="polite">
          <div className="flex items-baseline justify-between gap-3 tabular-nums">
            <span className="text-[15px] font-semibold">스크립트를 만드는 중이에요</span>
            <span className="text-[13px] text-muted-foreground">
              구간 {video.clipsDone} / {video.clipsTotal}
            </span>
          </div>
          <Progress
            value={(video.clipsDone / video.clipsTotal) * 100}
            aria-label="스크립트 만들기 진행"
            className="[&_[data-slot=progress-track]]:h-1.5"
          />
          <p className="border-t pt-3 text-[13px] text-muted-foreground">몇 분 걸려요. 이 화면을 떠나도 계속 만들어요.</p>
        </div>
      ) : (
        <div className="flex flex-col gap-1 rounded-3xl bg-muted p-4" role="alert">
          <span className="text-[15px] font-semibold">스크립트를 만들지 못했어요</span>
          <span className="text-[13px] text-muted-foreground">{FAILURE[video.failure ?? "error"]}</span>
          {needsLogin && <span className="text-[13px] text-destructive">다시 시도하려면 로그인해 주세요.</span>}
        </div>
      )}

      <BottomBar>
        <Link href="/" className={cn(buttonVariants({ variant: "outline", size: "lg" }), !making && signedIn ? "" : "flex-1")}>
          다른 영상 고르기
        </Link>
        {!making && signedIn && (
          <Button size="lg" className="flex-1" onClick={retry} disabled={retrying}>
            <RotateCcwIcon data-icon="inline-start" />
            다시 시도
          </Button>
        )}
      </BottomBar>
    </PageColumn>
  );
}
