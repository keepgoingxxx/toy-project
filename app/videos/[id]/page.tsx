import { notFound } from "next/navigation";

import { TranscriptionView } from "@/components/dictation/transcription-view";
import { WatchView } from "@/components/dictation/watch-view";
import { getVideo } from "@/lib/practice/catalog";
import { createClient } from "@/lib/supabase/server";

export default async function WatchPage({ params }: PageProps<"/videos/[id]">) {
  const found = await getVideo((await params).id);
  if (!found) notFound();
  const { video, sentences } = found;
  // Nothing to practice yet: the first part is still being made, failed, or had no speech.
  if (sentences.length === 0) {
    const { data } = await (await createClient()).auth.getClaims();
    return <TranscriptionView video={video} signedIn={Boolean(data?.claims)} />;
  }
  return <WatchView video={video} />;
}
