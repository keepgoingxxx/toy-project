import { notFound, redirect } from "next/navigation";

import { ResultView } from "@/components/dictation/result-view";
import { getVideo } from "@/lib/practice/catalog";

export default async function ResultPage({ params }: PageProps<"/videos/[id]/result">) {
  const { id } = await params;
  const found = await getVideo(id);
  if (!found) notFound();
  // Results come only after the whole video is made and practiced.
  if (!found.video.complete || found.sentences.length === 0) redirect(`/videos/${id}`);
  const { title, channel, durationSec, aiMade } = found.video;
  return (
    <ResultView
      video={{ id, title, channel, durationSec }}
      sentences={found.sentences.map((s) => s.text)}
      aiMade={aiMade}
    />
  );
}
