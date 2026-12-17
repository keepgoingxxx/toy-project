import spamEmail from "./data/_QdPW8JrYzQ.json";
import speakToListen from "./data/eIho2S0ZahI.json";
import type { PracticeSentence } from "./material";

export type PracticeVideo = {
  /** YouTube video ID. */
  id: string;
  title: string;
  channel: string;
  durationSec: number;
  sentences: PracticeSentence[];
  hiddenFromHome?: boolean;
};

export const VIDEOS: PracticeVideo[] = [
  {
    id: "_QdPW8JrYzQ",
    hiddenFromHome: true,
    title: "This Is What Happens When You Reply to Spam Email",
    channel: "TED",
    durationSec: 589,
    sentences: spamEmail.sentences as PracticeSentence[],
  },
  {
    id: "eIho2S0ZahI",
    title: "How to Speak So That People Want to Listen",
    channel: "TED",
    durationSec: 599,
    sentences: speakToListen.sentences as PracticeSentence[],
  },
];

export const findVideo = (id: string) => VIDEOS.find((v) => v.id === id);

export function formatDuration(totalSeconds: number) {
  const m = Math.floor(totalSeconds / 60);
  const s = Math.floor(totalSeconds % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

/** Where to practice a saved sentence again, or null if the captions no longer have it. */
export function practiceIndex(row: { video_id: string; sentence_index: number; sentence_text: string }): number | null {
  const sentences = findVideo(row.video_id)?.sentences;
  if (!sentences) return null;
  if (sentences[row.sentence_index]?.text === row.sentence_text) return row.sentence_index;
  // The caption file changed; follow the sentence by its text.
  const moved = sentences.findIndex((s) => s.text === row.sentence_text);
  return moved >= 0 ? moved : null;
}
