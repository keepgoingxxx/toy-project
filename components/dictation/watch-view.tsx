"use client";

import { ChevronLeftIcon, RotateCcwIcon, VideoOffIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button, buttonVariants } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Progress } from "@/components/ui/progress";
import { correctCount, progressStatus, restartProgress } from "@/lib/practice/progress";
import type { PracticeVideo } from "@/lib/practice/videos";
import { formatDuration } from "@/lib/practice/format-duration";
import { cn } from "@/lib/utils";

import { BottomBar, PageColumn } from "./page-shell";
import { useProgress } from "./use-progress";
import { YouTubePlayer } from "./youtube-player";

type Props = { video: Omit<PracticeVideo, "sentences"> & { sentenceCount: number; aiMade: boolean; complete: boolean } };

export function WatchView({ video }: Props) {
  const router = useRouter();
  const [unavailable, setUnavailable] = useState(false);
  const n = video.sentenceCount;
  // AI-made videos grow clip by clip; until complete their total is unknown,
  // so progress is shown in video time.
  const count = video.aiMade ? null : n;
  const timed = !video.complete;
  const progress = useProgress(video.id, count);
  const status = progress && progressStatus(progress, video.complete ? n : Infinity);
  const practice = `/videos/${video.id}/practice`;

  const restart = () => {
    restartProgress(video.id, count);
    router.push(practice);
  };

  return (
    <PageColumn>
      <Link href="/" className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "-ml-2 self-start")}>
        <ChevronLeftIcon data-icon="inline-start" />
        목록
      </Link>

      {unavailable ? (
        <Empty className="aspect-video min-h-[200px] w-auto flex-none gap-2 rounded-2xl bg-muted p-4 max-[480px]:-mx-4 max-[480px]:rounded-none">
          <EmptyHeader>
            <EmptyMedia variant="icon" className="bg-background text-muted-foreground">
              <VideoOffIcon />
            </EmptyMedia>
            <EmptyTitle className="text-[15px] font-semibold">이 영상을 재생할 수 없어요</EmptyTitle>
            <EmptyDescription className="max-w-72 text-[13px]">
              영상이 삭제되었거나, 다른 사이트에서는 재생할 수 없도록 바뀌었어요.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <YouTubePlayer videoId={video.id} onUnavailable={() => setUnavailable(true)} />
      )}

      <div>
        <h1 className="font-heading text-xl leading-snug font-semibold tracking-tight">{video.title}</h1>
        <p className="mt-1 text-[13px] text-muted-foreground">
          {video.channel} · {formatDuration(video.durationSec)}
          {video.complete && ` · 문장 ${n}개`}
        </p>
        {video.aiMade && (
          <p className="mt-1 text-[13px] text-muted-foreground">AI가 받아 적은 스크립트라 실제 말과 다를 수 있어요</p>
        )}
      </div>

      {!unavailable && status === "new" && (
        <div className="flex flex-col gap-3 rounded-3xl bg-card p-4 shadow-xs ring-1 ring-foreground/8">
          <ol className="flex flex-col gap-2.5">
            {["자막 없이 끝까지 봅니다.", `${timed ? "문장을" : `문장 ${n}개를`} 처음부터 하나씩 다시 듣고, 들은 그대로 입력합니다.`].map(
              (step, i) => (
                <li key={step} className="flex items-start gap-2.5">
                  <span className="grid size-[22px] shrink-0 place-items-center rounded-full bg-background text-xs font-semibold">
                    {i + 1}
                  </span>
                  <span>{step}</span>
                </li>
              ),
            )}
          </ol>
          <p className="border-t pt-3 text-[13px] text-muted-foreground">
            중간에 나가도 이 기기에 저장돼서 이어서 할 수 있어요.
          </p>
        </div>
      )}

      {!unavailable && progress && status !== "new" && (
        <div className="flex flex-col gap-3 rounded-3xl bg-card p-4 shadow-xs ring-1 ring-foreground/8">
          <div className="flex items-baseline justify-between gap-3 tabular-nums">
            <span className="text-[15px] font-semibold">
              {status === "done"
                ? "끝까지 받아썼어요"
                : timed
                  ? `${formatDuration(progress.at ?? 0)} / ${formatDuration(video.durationSec)}`
                  : `${progress.pos} / ${n} 문장`}
            </span>
            <span className="text-[13px] text-muted-foreground">
              {status === "done" ? `맞힌 문장 ${correctCount(progress)} / ${n}` : `${progress.pos + 1}번째 문장부터 이어서`}
            </span>
          </div>
          <Progress
            value={Math.min(timed ? (progress.at ?? 0) / video.durationSec : progress.pos / n, 1) * 100} aria-label="받아쓰기 진행" className="[&_[data-slot=progress-track]]:h-1.5" />
        </div>
      )}

      <BottomBar>
        {unavailable ? (
          <Link href="/" className={cn(buttonVariants({ size: "lg" }), "flex-1")}>
            다른 영상 고르기
          </Link>
        ) : status === "new" ? (
          <Link href={practice} className={cn(buttonVariants({ size: "lg" }), "flex-1")}>
            문장 연습 시작
          </Link>
        ) : status === "doing" ? (
          <>
            <Button variant="outline" size="lg" onClick={restart}>
              처음부터
            </Button>
            <Link href={practice} className={cn(buttonVariants({ size: "lg" }), "flex-1")}>
              이어서 하기
            </Link>
          </>
        ) : status === "done" ? (
          <>
            <Link href={`/videos/${video.id}/result`} className={buttonVariants({ variant: "outline", size: "lg" })}>
              결과 보기
            </Link>
            <Button size="lg" className="flex-1" onClick={restart}>
              <RotateCcwIcon data-icon="inline-start" />
              처음부터 다시
            </Button>
          </>
        ) : null}
      </BottomBar>
    </PageColumn>
  );
}
