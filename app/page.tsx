import { PageColumn } from "@/components/dictation/page-shell";
import { VideoList } from "@/components/dictation/video-list";
import { VIDEOS } from "@/lib/practice/videos";

export default function Home() {
  const videos = VIDEOS.map(({ sentences, ...video }) => ({ ...video, sentenceCount: sentences.length }));
  return (
    <PageColumn>
      <div>
        <h1 className="font-heading text-xl font-semibold tracking-tight">오늘 들을 영상</h1>
        <p className="mt-1 text-sm text-muted-foreground">영상 한 편을 자막 없이 보고, 처음부터 끝까지 받아써 보세요.</p>
      </div>
      <VideoList videos={videos} />
    </PageColumn>
  );
}
