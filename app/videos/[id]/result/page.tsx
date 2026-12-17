import { notFound } from "next/navigation";

import { ResultView } from "@/components/dictation/result-view";
import { findVideo, VIDEOS } from "@/lib/practice/videos";

export function generateStaticParams() {
  return VIDEOS.map((v) => ({ id: v.id }));
}

export default async function ResultPage({ params }: PageProps<"/videos/[id]/result">) {
  const video = findVideo((await params).id);
  if (!video) notFound();
  const { sentences, ...rest } = video;
  return <ResultView video={rest} sentences={sentences.map((s) => s.text)} />;
}
