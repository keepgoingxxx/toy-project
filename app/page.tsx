import { EarMascot } from "@/components/brand/ear-mascot";
import { PageColumn } from "@/components/dictation/page-shell";
import { VideoList } from "@/components/dictation/video-list";
import { VIDEOS } from "@/lib/practice/videos";

export default function Home() {
  const videos = VIDEOS.map(({ sentences, ...video }) => ({ ...video, sentenceCount: sentences.length }));
  return (
    <PageColumn>
      <div className="flex items-center gap-3 rounded-3xl bg-muted p-4">
        <EarMascot className="size-14 shrink-0" />
        <div>
          <h1 className="font-heading text-xl font-semibold tracking-tight">오늘 들을 영상</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            AI가 다 통역해 주기 전까지, 자막 없이 보고 한 문장씩 받아써 보세요.
          </p>
        </div>
      </div>
      <VideoList videos={videos} />
    </PageColumn>
  );
}
