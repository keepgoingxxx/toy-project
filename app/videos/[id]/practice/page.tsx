import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";

import { PracticeView } from "@/components/dictation/practice-view";
import { getVideo } from "@/lib/practice/catalog";

export default async function PracticePage({ params }: PageProps<"/videos/[id]/practice">) {
  const { id } = await params;
  const found = await getVideo(id);
  if (!found) notFound();
  // Not ready yet: the watch screen shows how far the script has come.
  if (!found.sentences) redirect(`/videos/${id}`);
  const { title, channel, durationSec } = found.video;
  // PracticeView reads `?s=`, so it renders on the client inside Suspense.
  return (
    <Suspense>
      <PracticeView video={{ id, title, channel, durationSec, sentences: found.sentences }} />
    </Suspense>
  );
}
