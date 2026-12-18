/** g: in-context meaning per word, null where a phrase covers it. ph: [word indices, meaning]. */
export type Meanings = { g: (string | null)[]; ph: [number[], string][] };
/** ko: Korean translation of the whole sentence, shown by the Korean-meaning hint. */
export type PracticeSentence = { text: string; start: number; end: number; wordEdges?: number[]; meanings: Meanings; ko: string };

export const sentenceWords = (text: string) => text.split(" ");

/** Splits leading and trailing punctuation off a word: `"Hello,` -> ["\"", "Hello", ","]. */
export function wordParts(word: string): [string, string, string] {
  const m = word.match(/^([^A-Za-z0-9£$]*)(.*?)([^A-Za-z0-9%]*)$/);
  return m && m[2] ? [m[1], m[2], m[3]] : ["", word, ""];
}

const phraseOf = (meanings: Meanings, index: number) => meanings.ph.find(([idx]) => idx.includes(index));

/** Word indices that have neither a meaning nor a phrase. */
export function coverageGaps(text: string, meanings: Meanings): number[] {
  return sentenceWords(text)
    .map((_, i) => i)
    .filter((i) => !meanings.g[i]?.trim() && !phraseOf(meanings, i));
}

/** Tapping a word selects its whole phrase when it belongs to one. */
export function selectionFor(meanings: Meanings, index: number): number[] {
  return phraseOf(meanings, index)?.[0] ?? [index];
}

export function meaningAt(text: string, meanings: Meanings, index: number) {
  const words = sentenceWords(text);
  const phrase = phraseOf(meanings, index);
  if (!phrase) return { label: wordParts(words[index])[1], meaning: meanings.g[index] ?? "" };
  const idx = [...phrase[0]].sort((a, b) => a - b);
  const label = idx
    .map((i, n) => (n > 0 && i !== idx[n - 1] + 1 ? "… " : "") + wordParts(words[i])[1])
    .join(" ");
  return { label, meaning: phrase[1] };
}
