"use client";

import { CircleCheckIcon } from "lucide-react";
import Image from "next/image";
import Link from "next/link";

import { Item, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from "@/components/ui/item";
import { Progress } from "@/components/ui/progress";
import { correctCount, progressStatus } from "@/lib/practice/progress";
import type { VideoSummary } from "@/lib/practice/catalog";
import { formatDuration } from "@/lib/practice/format-duration";

import { useProgress } from "./use-progress";

function VideoProgress({ video }: { video: VideoSummary }) {
  const progress = useProgress(video.id, video.aiMade ? null : video.sentenceCount);
  if (!progress) return null;
  // Until every clip is made the total is unknown, so progress is shown in video time.
  const status = progressStatus(progress, video.complete ? video.sentenceCount : Infinity);
  if (status === "doing") {
    const timed = !video.complete;
    const value = timed ? (progress.at ?? 0) / video.durationSec : progress.pos / video.sentenceCount;
    return (
      <div className="mt-2 flex items-center gap-2 text-xs text-muted-foreground tabular-nums">
        <Progress
          value={Math.min(value, 1) * 100}
          aria-label="받아쓰기 진행"
          className="w-28 [&_[data-slot=progress-track]]:h-1"
        />
        <span>
          {timed
            ? `${formatDuration(progress.at ?? 0)} / ${formatDuration(video.durationSec)}`
            : `${progress.pos} / ${video.sentenceCount}`}
        </span>
      </div>
    );
  }
  if (status === "done") {
    return (
      <div className="mt-2 flex items-center gap-1 text-xs text-muted-foreground tabular-nums">
        <CircleCheckIcon className="size-3.5 text-correct" aria-hidden />
        완료 · 맞힌 문장 {correctCount(progress)} / {video.sentenceCount}
      </div>
    );
  }
  return null;
}

export function VideoList({ videos }: { videos: VideoSummary[] }) {
  return (
    <ItemGroup className="gap-3">
      {videos.map((video) => (
        <Item
          key={video.id}
          size="xs"
          className="items-start rounded-3xl bg-card p-2.5 shadow-xs ring-1 ring-foreground/8 transition hover:-translate-y-px hover:shadow-md hover:ring-primary/30"
          render={<Link href={`/videos/${video.id}`} />}
        >
          <ItemMedia className="relative aspect-video w-32 overflow-hidden rounded-2xl bg-muted">
            <Image
              src={`https://i.ytimg.com/vi/${video.id}/hqdefault.jpg`}
              alt=""
              fill
              sizes="128px"
              className="object-cover"
            />
            <span className="absolute right-1.5 bottom-1.5 rounded-full bg-black/70 px-1.5 py-px text-[11px] font-medium text-white tabular-nums">
              {formatDuration(video.durationSec)}
            </span>
          </ItemMedia>
          <ItemContent className="min-w-0">
            <ItemTitle className="line-clamp-2 text-[15px] leading-snug">{video.title}</ItemTitle>
            <ItemDescription className="text-[13px]">
              {video.channel} · {video.complete ? `문장 ${video.sentenceCount}개` : "연습하면서 이어서 준비돼요"}
            </ItemDescription>
            <VideoProgress video={video} />
          </ItemContent>
        </Item>
      ))}
    </ItemGroup>
  );
}
