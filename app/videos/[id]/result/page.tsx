import { notFound, redirect } from "next/navigation";

import { ResultView } from "@/components/dictation/result-view";
import { getVideo } from "@/lib/practice/catalog";

export default async function ResultPage({ params }: PageProps<"/videos/[id]/result">) {
  const { id } = await params;
  const found = await getVideo(id);
  if (!found) notFound();
  if (!found.sentences) redirect(`/videos/${id}`);
  const { title, channel, durationSec } = found.video;
  return <ResultView video={{ id, title, channel, durationSec }} sentences={found.sentences.map((s) => s.text)} />;
}
