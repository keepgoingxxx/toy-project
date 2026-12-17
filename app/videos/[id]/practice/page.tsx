import { notFound } from "next/navigation";
import { Suspense } from "react";

import { PracticeView } from "@/components/dictation/practice-view";
import { findVideo, VIDEOS } from "@/lib/practice/videos";

export function generateStaticParams() {
  return VIDEOS.map((v) => ({ id: v.id }));
}

export default async function PracticePage({ params }: PageProps<"/videos/[id]/practice">) {
  const video = findVideo((await params).id);
  if (!video) notFound();
  // PracticeView reads `?s=`, so it renders on the client inside Suspense.
  return (
    <Suspense>
      <PracticeView video={video} />
    </Suspense>
  );
}
