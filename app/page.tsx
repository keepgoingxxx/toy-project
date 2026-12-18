import Link from "next/link";
import { timingAdmin } from "@/lib/practice/timing-overrides";
import { EarMascot } from "@/components/brand/ear-mascot";
import { AddVideoForm } from "@/components/dictation/add-video-form";
import { PageColumn } from "@/components/dictation/page-shell";
import { VideoList } from "@/components/dictation/video-list";
import { listVideos } from "@/lib/practice/catalog";
import { createClient } from "@/lib/supabase/server";

export default async function Home() {
  const supabase = await createClient();
  const [{ data }, videos] = await Promise.all([supabase.auth.getClaims(), listVideos()]);
  return (
    <PageColumn>
      <section className="relative overflow-hidden rounded-[2rem] bg-gradient-to-br from-primary/12 via-primary/5 to-transparent p-5 ring-1 ring-primary/15">
        <EarMascot className="absolute -right-3 -bottom-4 size-28 opacity-90" />
        <p className="text-xs font-medium tracking-wide text-primary">AI가 다 통역해 주기 전까지</p>
        <p className="mt-1 font-heading text-2xl leading-tight font-bold tracking-tight">
          자막 없이 듣고,
          <br />한 문장씩 받아쓰기
        </p>
        <p className="mt-2 max-w-[16rem] text-sm text-muted-foreground">
          좋아하는 영상으로 영어 귀를 열어 보세요.
        </p>
      </section>
      <h1 className="-mb-1 px-1 font-heading text-base font-semibold">오늘 들을 영상</h1>
      <AddVideoForm videos={videos} signedIn={Boolean(data?.claims)} />
      <VideoList videos={videos} />
      {data?.claims && await timingAdmin() && (
        <Link href="/admin" className="self-end text-sm underline">관리자 페이지</Link>
      )}
    </PageColumn>
  );
}
