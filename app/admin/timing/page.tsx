import { notFound } from "next/navigation";
import Link from "next/link";
import { listVideos } from "@/lib/practice/catalog";
import { VIDEOS } from "@/lib/practice/videos";
import { timingAdmin } from "@/lib/practice/timing-overrides";
import { TimingPanel } from "./panel";

export const maxDuration = 120;

export default async function TimingPage() {
  if (!(await timingAdmin())) notFound();
  const videos = (await listVideos()).map(({ id, title, durationSec }) => ({ id, title, durationSec }));
  for (const { id, title, durationSec } of VIDEOS) {
    if (!videos.some((v) => v.id === id)) videos.push({ id, title, durationSec });
  }
  return (
    <main className="mx-auto w-full max-w-4xl space-y-5 px-4 py-6">
      <Link href="/admin" className="text-sm text-muted-foreground">
        ← 관리자
      </Link>
      <h1 className="mt-4 text-2xl font-bold">싱크 검증</h1>
      <p className="text-sm text-muted-foreground">
        1차는 새로 받아쓴 문장과 원문이 일치할 때 표시해요. 2차는 저장된 영어 문장을 음성과 다시 맞춰요. 시간
        차이는 현재 자막 기준이며 실제 발화 오차와 다를 수 있어요.
      </p>
      <TimingPanel videos={videos} />
    </main>
  );
}
