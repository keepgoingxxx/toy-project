import { CircleCheckIcon, LogInIcon, RotateCcwIcon } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";

import { reviewPage, ReviewPages } from "@/components/dictation/review-pages";
import { PageColumn } from "@/components/dictation/page-shell";
import { MarkedSentence } from "@/components/dictation/result-view";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import type { AccountResult } from "@/lib/practice/account-results";
import { reviewMatches } from "@/lib/practice/catalog";
import { VIDEOS } from "@/lib/practice/videos";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

type Row = Pick<AccountResult, "video_id" | "sentence_index" | "sentence_text" | "missed" | "revealed">;

function Notice({ icon, title, description, action }: { icon: ReactNode; title: string; description: string; action?: ReactNode }) {
  return (
    <Empty className="flex-none gap-2 rounded-3xl bg-muted px-4 py-8">
      <EmptyHeader>
        <EmptyMedia variant="icon" className="bg-background text-muted-foreground">
          {icon}
        </EmptyMedia>
        <EmptyTitle className="text-[15px] font-semibold">{title}</EmptyTitle>
        <EmptyDescription className="text-[13px]">{description}</EmptyDescription>
      </EmptyHeader>
      {action}
    </Empty>
  );
}

export default async function MissedSentencesPage({ searchParams }: PageProps<"/missed">) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  const userId = auth?.claims?.sub;

  if (!userId) {
    return (
      <PageColumn>
        <h1 className="pt-2 font-heading text-xl font-semibold tracking-tight">틀린 문장</h1>
        <Notice
          icon={<LogInIcon />}
          title="로그인하면 틀린 문장을 모아 볼 수 있어요"
          description="로그인한 뒤 확인한 문장부터 계정에 모입니다. 로그인하지 않으면 진행은 이 기기에만 저장돼요."
          action={
            <Link href="/auth/login?next=/missed" className={buttonVariants({ size: "sm" })}>
              로그인
            </Link>
          }
        />
      </PageColumn>
    );
  }

  // RLS limits this to the signed-in user's own rows; the filter states the intent.
  const { page, from, to } = reviewPage((await searchParams).page);
  const { data, error, count } = await supabase
    .from("sentence_results")
    .select("video_id, sentence_index, sentence_text, missed, revealed", { count: "exact" })
    .eq("user_id", userId)
    .eq("correct", false)
    .order("video_id")
    .order("sentence_index")
    .range(from, to);
  const rows = (data ?? []) as Row[];
  if (page > 1 && (error?.code === "PGRST103" || (!error && rows.length === 0))) redirect("/missed");
  const matches = await reviewMatches(rows);

  const groups = new Map<string, Row[]>();
  for (const row of rows) {
    const group = groups.get(row.video_id);
    if (group) group.push(row);
    else groups.set(row.video_id, [row]);
  }
  // Practice videos first in their list order, then anything else the account has.
  const order = (id: string) => {
    const i = VIDEOS.findIndex((v) => v.id === id);
    return i < 0 ? VIDEOS.length : i;
  };
  const videoIds = [...groups.keys()].sort((a, b) => order(a) - order(b));
  const total = rows.length;

  return (
    <PageColumn>
      <div className="flex flex-col gap-1 pt-2">
        <h1 className="font-heading text-xl font-semibold tracking-tight">틀린 문장</h1>
        <p className="text-[13px] text-muted-foreground">
          틀렸거나 정답을 본 문장이에요. 다시 풀어 맞히면 목록에서 빠집니다.
        </p>
      </div>

      {error ? (
        <Notice icon={<RotateCcwIcon />} title="틀린 문장을 불러오지 못했어요" description="잠시 뒤 다시 열어 주세요." />
      ) : total === 0 ? (
        <Notice icon={<CircleCheckIcon />} title="틀린 문장이 없어요" description="로그인한 뒤 확인한 문장 중 틀린 문장이 여기에 모입니다." />
      ) : (
        videoIds.map((videoId) => {
          const list = groups.get(videoId)!;
          const video = matches.get(list[0]);
          const indices = list.map(row => matches.get(row)?.at).filter(at => at != null);
          return (
            <section key={videoId} className="flex flex-col gap-1">
              <h2 className="flex items-baseline justify-between gap-2 text-[15px] font-semibold">
                <span>{video?.title ?? videoId}</span>
                <span className="shrink-0 text-[13px] font-normal text-muted-foreground tabular-nums">{(count ?? 0) > rows.length && "이 페이지에서 "}{list.length}문장</span>
              </h2>
              {indices.length > 0 && (
                <Link prefetch={false} className={buttonVariants({ size: "sm" })}
                  href={`/videos/${videoId}/practice?review=${indices.join(",")}`}>
                  오답 집중 복습 · {indices.length}문장
                </Link>
              )}
              <ul className="flex flex-col">
                {list.map((row) => {
                  const match = matches.get(row);
                  const at = match?.at ?? null;
                  const ko = match?.ko;
                  return (
                    <li key={row.sentence_index} className="flex flex-col gap-1.5 border-t py-3 last:border-b">
                      <div className="flex items-start justify-between gap-2.5">
                        <MarkedSentence text={row.sentence_text} missed={row.missed} />
                        {row.revealed && (
                          <Badge variant="outline" className="mt-px shrink-0 bg-background text-[11px] text-muted-foreground">
                            정답 봄
                          </Badge>
                        )}
                      </div>
                      {ko && <p className="text-[13px] text-muted-foreground">{ko}</p>}
                      {at !== null && (
                        <Link
                          href={`/videos/${videoId}/practice?s=${at}`}
                          className={cn(buttonVariants({ variant: "outline", size: "sm" }), "self-start")}
                        >
                          <RotateCcwIcon data-icon="inline-start" />
                          {at + 1}번 문장 다시 연습
                        </Link>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })
      )}
      {!error && <ReviewPages page={page} total={count ?? rows.length} path="/missed" />}
    </PageColumn>
  );
}
