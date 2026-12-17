"use client";

import { CircleCheckIcon, CircleXIcon, RotateCcwIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useEffect, useRef, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { sentenceWords, wordParts } from "@/lib/practice/material";
import { correctCount, progressStatus, restartProgress, type SentenceResult } from "@/lib/practice/progress";
import type { PracticeVideo } from "@/lib/practice/videos";
import { cn } from "@/lib/utils";

import { BottomBar, PageColumn } from "./page-shell";
import { useProgress } from "./use-progress";

type Props = { video: Omit<PracticeVideo, "sentences">; sentences: string[]; aiMade?: boolean };

export function MarkedSentence({ text, missed }: { text: string; missed: number[] }) {
  const missedWords = new Set(missed);
  return (
    <p lang="en" className="text-[15px] leading-normal">
      {sentenceWords(text).map((word, i) => {
        const [lead, core, tail] = wordParts(word);
        return (
          <Fragment key={i}>
            {i > 0 && " "}
            {missedWords.has(i) ? (
              <>
                {lead}
                <mark className="missed-word px-0.5 text-foreground">{core}</mark>
                {tail}
              </>
            ) : (
              word
            )}
          </Fragment>
        );
      })}
    </p>
  );
}

export function ResultView({ video, sentences, aiMade = false }: Props) {
  const router = useRouter();
  const n = sentences.length;
  // AI-made videos keep progress across added clips; see SentenceCount.
  const count = aiMade ? null : n;
  const progress = useProgress(video.id, count);
  const [tab, setTab] = useState<"review" | "all">("review");
  const done = progress && progressStatus(progress, n) === "done";
  // Restarting resets progress on the way out; that must not trigger the redirect below.
  const leaving = useRef(false);

  useEffect(() => {
    if (progress && !done && !leaving.current) router.replace(`/videos/${video.id}`);
  }, [progress, done, router, video.id]);
  if (!progress || !done) return null;

  const rows = sentences.map((text, i) => ({ text, i, result: progress.results[i] as SentenceResult }));
  const review = rows.filter((r) => !r.result?.correct);
  const list = tab === "review" ? review : rows;

  const restart = () => {
    leaving.current = true;
    restartProgress(video.id, count);
    router.push(`/videos/${video.id}/practice`);
  };

  return (
    <PageColumn>
      <div className="flex flex-col gap-1 pt-2">
        <p className="text-[13px] text-muted-foreground">{video.title}</p>
        <h1 className="font-heading text-xl font-semibold tracking-tight">끝까지 받아썼어요</h1>
        <p className="mt-3 flex items-baseline gap-1.5">
          <b className="text-4xl leading-none font-bold tracking-tight tabular-nums">{correctCount(progress)}</b>
          <span className="text-xl font-semibold text-muted-foreground">/ {n}</span>
          <span className="ml-1 text-muted-foreground">맞힌 문장</span>
        </p>
        <p className="text-[13px] text-muted-foreground">
          힌트 사용 {rows.filter((r) => r.result?.hint).length} · 정답 봄 {rows.filter((r) => r.result?.revealed).length}
        </p>
      </div>

      <Tabs value={tab} onValueChange={(v) => setTab(v as "review" | "all")}>
        <TabsList className="w-full">
          <TabsTrigger value="review">
            다시 볼 문장<span className="text-muted-foreground tabular-nums">{review.length}</span>
          </TabsTrigger>
          <TabsTrigger value="all">
            전체<span className="text-muted-foreground tabular-nums">{n}</span>
          </TabsTrigger>
        </TabsList>
      </Tabs>

      {list.length === 0 ? (
        <Empty className="flex-none gap-2 rounded-3xl bg-muted px-4 py-8">
          <EmptyHeader>
            <EmptyMedia variant="icon" className="bg-background text-muted-foreground">
              <CircleCheckIcon />
            </EmptyMedia>
            <EmptyTitle className="text-[15px] font-semibold">다시 볼 문장이 없어요</EmptyTitle>
            <EmptyDescription className="text-[13px]">모든 문장을 맞혔어요.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <ul className="flex flex-col">
          {list.map(({ text, i, result }) => (
            <li key={i} className="grid grid-cols-[auto_1fr_auto] items-start gap-2.5 border-t py-3 last:border-b">
              {result?.correct ? (
                <CircleCheckIcon className="mt-[3px] size-[18px] text-correct" aria-label="맞음" />
              ) : (
                <CircleXIcon className="mt-[3px] size-[18px] text-destructive" aria-label="틀림" />
              )}
              <MarkedSentence text={text} missed={result?.missed ?? []} />
              {result?.revealed ? (
                <Badge variant="outline" className="mt-px bg-background text-[11px] text-muted-foreground">
                  정답 봄
                </Badge>
              ) : result?.hint ? (
                <Badge variant="outline" className="mt-px bg-background text-[11px] text-muted-foreground">
                  힌트
                </Badge>
              ) : (
                <span />
              )}
            </li>
          ))}
        </ul>
      )}

      <BottomBar>
        <Button variant="outline" size="lg" onClick={restart}>
          <RotateCcwIcon data-icon="inline-start" />
          처음부터 다시
        </Button>
        <Link href="/" className={cn(buttonVariants({ size: "lg" }), "flex-1")}>
          다른 영상 고르기
        </Link>
      </BottomBar>
    </PageColumn>
  );
}
