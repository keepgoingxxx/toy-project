import type { Cue } from "./srt";

export type TimedSentence = { text: string; start: number; end: number };

type TimedWord = { text: string; start: number; end: number };

const MAX_WORDS = 25;
const MIN_PART_WORDS = 5;

const SOUND = /\[[^\]]*\]|\((?:laughter|laughs|applause|music|cheers|cheering|sighs|silence|inaudible)\)/gi;
const SPEAKER = /^(?:>>\s*|[A-Z][A-Z'.-]*(?: [A-Z][A-Z'.-]*)?:\s+)/;
const ABBREVIATIONS = new Set(["mr.", "mrs.", "ms.", "dr.", "st.", "vs."]);

function clean(text: string) {
  return text.replace(SOUND, " ").trim().replace(SPEAKER, "").replace(/\s+/g, " ").trim();
}

// Spread each cue's time over its words by length, so a sentence that ends
// mid-cue gets an estimated boundary.
function timedWords(cues: Cue[]): TimedWord[] {
  return cues.flatMap((cue, i) => {
    // Overlapping cues should not replay the beginning of the next line.
    const nextStart = cues[i + 1]?.start;
    const end = nextStart > cue.start ? Math.min(cue.end, nextStart) : cue.end;
    const words = clean(cue.text).split(" ").filter(Boolean);
    const total = words.reduce((sum, w) => sum + w.length + 1, 0);
    let at = cue.start;
    return words.map((text) => {
      const start = at;
      at += ((end - cue.start) * (text.length + 1)) / total;
      return { text, start, end: at };
    });
  });
}

const CONJUNCTIONS = new Set(["and", "but", "so", "because", "which", "who", "when", "while", "if", "or", "then"]);

function endsSentence(word: string, next: string | undefined) {
  if (/[.?!]["'”’)]*$/.test(word)) return !ABBREVIATIONS.has(word.toLowerCase());
  // A closing quote followed by a capitalised word starts a new utterance: `"ONE LOVE" I said`.
  return /["”]$/.test(word) && !/^["“]/.test(word) && next !== undefined && /^["“]?[A-Z]/.test(next);
}

function bestCut(words: TimedWord[], isCut: (i: number) => boolean) {
  const middle = words.length / 2;
  let best = -1;
  for (let cut = MIN_PART_WORDS; cut <= words.length - MIN_PART_WORDS; cut++) {
    if (isCut(cut) && (best < 0 || Math.abs(cut - middle) < Math.abs(best - middle))) best = cut;
  }
  return best;
}

function splitLong(words: TimedWord[]): TimedWord[][] {
  if (words.length <= MAX_WORDS) return [words];
  let cut = bestCut(words, (i) => /[,;:]["'”’]*$/.test(words[i - 1].text));
  if (cut < 0) cut = bestCut(words, (i) => CONJUNCTIONS.has(words[i].text.toLowerCase()));
  if (cut < 0) return [words];
  return [...splitLong(words.slice(0, cut)), ...splitLong(words.slice(cut))];
}

export function buildSentences(cues: Cue[]): TimedSentence[] {
  const groups: TimedWord[][] = [];
  let current: TimedWord[] = [];
  const words = timedWords(cues);
  words.forEach((word, i) => {
    current.push(word);
    if (endsSentence(word.text, words[i + 1]?.text)) {
      groups.push(current);
      current = [];
    }
  });
  if (current.length) groups.push(current);

  return groups.flatMap(splitLong).map((words) => ({
    text: words.map((w) => w.text).join(" "),
    start: words[0].start,
    end: words[words.length - 1].end,
  }));
}
