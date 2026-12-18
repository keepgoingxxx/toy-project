import { WordReview } from "@/components/dictation/study";
import { BookmarkIcon, LogInIcon, RotateCcwIcon } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";

import { reviewPage, ReviewPages } from "@/components/dictation/review-pages";
import { PageColumn } from "@/components/dictation/page-shell";
import { buttonVariants } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { RemoveWordButton } from "@/components/words/remove-word-button";
import type { SavedWord } from "@/lib/practice/saved-words";
import { reviewMatches } from "@/lib/practice/catalog";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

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

export default async function WordListPage({ searchParams }: PageProps<"/words">) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  const userId = auth?.claims?.sub;

  if (!userId) {
    return (
      <PageColumn>
        <h1 className="pt-2 font-heading text-xl font-semibold tracking-tight">단어장</h1>
        <Notice
          icon={<LogInIcon />}
          title="로그인하면 단어장을 쓸 수 있어요"
          description="연습 중에 모르는 단어를 눌러 단어장에 추가하면 계정에 모입니다."
          action={
            <Link href="/auth/login?next=/words" className={buttonVariants({ size: "sm" })}>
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
    .from("saved_words")
    .select("id, word, meaning, video_id, sentence_index, sentence_text, sentence_ko, created_at", { count: "exact" })
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(from, to);
  const rows = (data ?? []) as SavedWord[];
  if (page > 1 && (error?.code === "PGRST103" || (!error && rows.length === 0))) redirect("/words");
  const matches = await reviewMatches(rows);

  return (
    <PageColumn>
      <div className="flex flex-col gap-1 pt-2">
        <h1 className="flex items-baseline justify-between gap-2 font-heading text-xl font-semibold tracking-tight">
          <span>단어장</span>
          {rows.length > 0 && (
            <span className="text-[13px] font-normal text-muted-foreground tabular-nums">{count ?? rows.length}개</span>
          )}
        </h1>
        <p className="text-[13px] text-muted-foreground">연습하며 추가한 단어예요. 최근에 추가한 단어가 위에 있어요.</p>
      </div>

      {!error && rows.length > 0 && <WordReview key={page} rows={rows} user={userId} />}
      {error ? (
        <Notice icon={<RotateCcwIcon />} title="단어장을 불러오지 못했어요" description="잠시 뒤 다시 열어 주세요." />
      ) : rows.length === 0 ? (
        <Notice
          icon={<BookmarkIcon />}
          title="아직 추가한 단어가 없어요"
          description="문장을 확인한 뒤 정답 문장의 단어를 누르고 '단어장에 추가'를 눌러 보세요."
        />
      ) : (
        <ul className="flex flex-col">
          {rows.map((row) => {
            const video = matches.get(row);
            const at = video?.at ?? null;
            return (
              <li key={row.id} className="flex flex-col gap-1.5 border-t py-3 last:border-b">
                <div className="flex items-start justify-between gap-2">
                  <p className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 text-[15px]">
                    <b lang="en" className="font-semibold">
                      {row.word}
                    </b>
                    <span>{row.meaning}</span>
                  </p>
                  <RemoveWordButton id={row.id} word={row.word} />
                </div>
                <p lang="en" className="text-[14px] leading-normal">
                  {row.sentence_text}
                </p>
                {row.sentence_ko && <p className="text-[13px] text-muted-foreground">{row.sentence_ko}</p>}
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                  {at !== null && (
                    <Link
                      href={`/videos/${row.video_id}/practice?s=${at}`}
                      className={cn(buttonVariants({ variant: "outline", size: "sm" }), "self-start")}
                    >
                      <RotateCcwIcon data-icon="inline-start" />
                      이 문장 다시 연습
                    </Link>
                  )}
                  <span className="text-[12px] text-muted-foreground">
                    {video?.title ?? row.video_id} · {(at ?? row.sentence_index) + 1}번 문장
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {!error && <ReviewPages page={page} total={count ?? rows.length} path="/words" />}
    </PageColumn>
  );
}
