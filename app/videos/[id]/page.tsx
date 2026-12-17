import { notFound } from "next/navigation";

import { WatchView } from "@/components/dictation/watch-view";
import { findVideo, VIDEOS } from "@/lib/practice/videos";

export function generateStaticParams() {
  return VIDEOS.map((v) => ({ id: v.id }));
}

export default async function WatchPage({ params }: PageProps<"/videos/[id]">) {
  const video = findVideo((await params).id);
  if (!video) notFound();
  const { sentences, ...rest } = video;
  return <WatchView video={{ ...rest, sentenceCount: sentences.length }} />;
}
