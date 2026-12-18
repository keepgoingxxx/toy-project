import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";

import { PracticeView } from "@/components/dictation/practice-view";
import { readTiming } from "@/lib/practice/timing-overrides";
import { getVideo } from "@/lib/practice/catalog";
import { createClient } from "@/lib/supabase/server";

export default async function PracticePage({ params }: PageProps<"/videos/[id]/practice">) {
  const { id } = await params;
  const found = await getVideo(id);
  if (!found) notFound();
  const { video, sentences } = found;
  // Nothing made yet: the watch screen shows how the first part is coming along.
  if (sentences.length === 0) redirect(`/videos/${id}`);
  const [{ data }, timing] = await Promise.all([
    (await createClient()).auth.getClaims(),
    readTiming(id, sentences, video.durationSec).catch(() => null),
  ]);
  const { title, channel, durationSec } = video;
  // PracticeView reads `?s=`, so it renders on the client inside Suspense.
  return (
    <Suspense>
      <PracticeView
        video={{ id, title, channel, durationSec, sentences: timing?.sentences ?? sentences }}
        growth={
          video.aiMade
            ? { complete: video.complete, madeUntilSec: video.madeUntilSec, pending: video.pending, signedIn: Boolean(data?.claims) }
            : undefined
        }
      />
    </Suspense>
  );
}
