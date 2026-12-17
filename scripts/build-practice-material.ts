// Setup-only tool: turn a reviewed caption file into practice material.
// Splits the captions into sentences and asks Gemini once for the in-context
// Korean meaning of every word and phrase, plus a Korean translation of each
// sentence. The app never calls Gemini.
// See docs/decisions/caption-source.md.
//
// Usage: bun scripts/build-practice-material.ts <youtube-video-id>
// Reads data/captions/<id>.srt, writes lib/practice/data/<id>.json.
// Reads GEMINI_API_KEY and GEMINI_MODEL (default gemini-3.5-flash).

import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import { coverageGaps, type Meanings, type PracticeSentence } from "../lib/practice/material";
import { buildSentences } from "../lib/practice/sentences";
import { parseSrt } from "../lib/practice/srt";

const API = "https://generativelanguage.googleapis.com/v1beta";
// Sentences per gloss request; raise it (GLOSS_BATCH) to spend fewer requests.
const BATCH = Number(process.env.GLOSS_BATCH) || 12;

const key = process.env.GEMINI_API_KEY;
const model = process.env.GEMINI_MODEL ?? "gemini-3.5-flash";
const id = process.argv[2];
if (!key || !id) {
  console.error("Usage: GEMINI_API_KEY=... bun scripts/build-practice-material.ts <video-id>");
  process.exit(1);
}

const SCHEMA = {
  type: "object",
  properties: {
    sentences: {
      type: "array",
      items: {
        type: "object",
        properties: {
          index: { type: "integer" },
          phrases: {
            type: "array",
            items: {
              type: "object",
              properties: {
                words: { type: "array", items: { type: "integer" } },
                meaning: { type: "string" },
              },
              required: ["words", "meaning"],
            },
          },
          words: {
            type: "array",
            items: {
              type: "object",
              properties: { word: { type: "integer" }, meaning: { type: "string" } },
              required: ["word", "meaning"],
            },
          },
        },
        required: ["index", "phrases", "words"],
      },
    },
  },
  required: ["sentences"],
};

const PROMPT = `You write glosses for Korean learners of English who are practicing listening dictation.
For each English sentence below, the words are numbered from 0. Give the Korean meaning that each word has in THIS sentence.
- First find idioms and multi-word expressions whose meaning is not the sum of their words (phrasal verbs like "put off", fixed phrases like "a lot of", "kind of", "hold tight"). Put each in "phrases" with the word numbers it covers (they may be separated, like "knock it on the head" or "put ... off") and one short Korean meaning for the whole expression.
- Then put every remaining word in "words" with a short Korean meaning in context. Every word number must appear exactly once, either in one phrase or in "words".
- Keep meanings short (a few Korean words). For function words, say their role briefly, e.g. "그 (관사)", "~하지 않는다 (does not)". For names, give the reading and what it is, e.g. "솔로몬 (사람 이름)".
Return JSON only.`;

type Answer = {
  sentences: { index: number; phrases: { words: number[]; meaning: string }[]; words: { word: number; meaning: string }[] }[];
};

const wordsOf = (text: string) => text.split(" ");

async function gloss(batch: { index: number; text: string }[]): Promise<Answer> {
  const listing = batch
    .map((s) => `Sentence ${s.index}: ${s.text}\n${wordsOf(s.text).map((w, i) => `${i}=${w}`).join("  ")}`)
    .join("\n\n");
  return (await ask(`${PROMPT}\n\n${listing}`, SCHEMA)) as Answer;
}

async function ask(text: string, schema: object): Promise<unknown> {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(`${API}/models/${model}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": key! },
      body: JSON.stringify({
        contents: [{ parts: [{ text }] }],
        generationConfig: { temperature: 0, responseMimeType: "application/json", responseSchema: schema },
      }),
    });
    const body = await res.text();
    if ((res.status === 429 || res.status === 500 || res.status === 503) && attempt < 4) {
      console.warn(`  Gemini ${res.status}, retrying`);
      await new Promise((r) => setTimeout(r, (res.status === 429 ? 65 : 15 * attempt) * 1000));
      continue;
    }
    if (!res.ok) throw new Error(`Gemini ${res.status}: ${body.slice(0, 500)}`);
    const data = JSON.parse(body);
    return JSON.parse(data.candidates[0].content.parts.map((p: { text?: string }) => p.text ?? "").join(""));
  }
}

function toMeanings(text: string, answer: Answer["sentences"][number] | undefined): Meanings {
  const n = wordsOf(text).length;
  const g: (string | null)[] = new Array(n).fill(null);
  const covered = new Set<number>();
  const ph: Meanings["ph"] = [];
  for (const p of answer?.phrases ?? []) {
    const idx = [...new Set(p.words)].filter((i) => i >= 0 && i < n && !covered.has(i)).sort((a, b) => a - b);
    if (idx.length < 2 || !p.meaning.trim()) continue;
    idx.forEach((i) => covered.add(i));
    ph.push([idx, p.meaning.trim()]);
  }
  for (const w of answer?.words ?? []) {
    if (w.word >= 0 && w.word < n && !covered.has(w.word) && w.meaning.trim()) g[w.word] = w.meaning.trim();
  }
  return { g, ph };
}

const out = path.join("lib", "practice", "data", `${id}.json`);
const save = async () => {
  await mkdir(path.dirname(out), { recursive: true });
  await writeFile(out, `${JSON.stringify({ sentences }, null, 1)}\n`);
};

// Meanings already written for the same sentence text are kept, so a rerun
// after a failure only asks for what is missing.
const previous = await readFile(out, "utf8")
  .then((t) => (JSON.parse(t) as { sentences: PracticeSentence[] }).sentences, () => [] as PracticeSentence[]);
const known = new Map(previous.map((s) => [s.text, s.meanings]));
const knownKo = new Map(previous.map((s) => [s.text, s.ko]));

const srt = await readFile(path.join("data", "captions", `${id}.srt`), "utf8");
const sentences: PracticeSentence[] = buildSentences(parseSrt(srt)).map((s) => {
  const kept = known.get(s.text);
  return {
    text: s.text,
    start: Math.round(s.start * 1000) / 1000,
    end: Math.round(s.end * 1000) / 1000,
    meanings: kept && coverageGaps(s.text, kept).length === 0 ? kept : { g: wordsOf(s.text).map(() => null), ph: [] },
    ko: knownKo.get(s.text) ?? "",
  };
});

const missing = () => sentences.map((_, i) => i).filter((i) => coverageGaps(sentences[i].text, sentences[i].meanings).length);
let pending = missing();
for (let round = 0; round < 4 && pending.length; round++) {
  for (let b = 0; b < pending.length; b += BATCH) {
    const batch = pending.slice(b, b + BATCH).map((index) => ({ index, text: sentences[index].text }));
    const answer = await gloss(batch);
    for (const { index, text } of batch) {
      const meanings = toMeanings(text, answer.sentences.find((s) => s.index === index));
      if (coverageGaps(text, meanings).length === 0) sentences[index].meanings = meanings;
    }
    await save();
    console.log(`round ${round + 1}: ${Math.min(b + BATCH, pending.length)} / ${pending.length}`);
  }
  pending = missing();
}

// Whole-sentence translations, shown by the Korean-meaning hint.
const KO_BATCH = 45;
const KO_SCHEMA = {
  type: "object",
  properties: {
    sentences: {
      type: "array",
      items: {
        type: "object",
        properties: { index: { type: "integer" }, ko: { type: "string" } },
        required: ["index", "ko"],
      },
    },
  },
  required: ["sentences"],
};
const untranslated = () => sentences.map((_, i) => i).filter((i) => !sentences[i].ko.trim());
for (let round = 0; round < 3 && untranslated().length; round++) {
  const todo = untranslated();
  for (let b = 0; b < todo.length; b += KO_BATCH) {
    const batch = todo.slice(b, b + KO_BATCH);
    // Neighbouring sentences give the translation its context.
    const listing = batch.map((i) => `Sentence ${i}: ${sentences[i].text}`).join("\n");
    const answer = (await ask(
      `Translate each English sentence from a talk into natural Korean for a learner checking what they heard. The sentences are consecutive lines of one talk. Return JSON only.\n\n${listing}`,
      KO_SCHEMA,
    )) as { sentences: { index: number; ko: string }[] };
    for (const { index, ko } of answer.sentences) {
      if (batch.includes(index) && ko.trim()) sentences[index].ko = ko.trim();
    }
    await save();
    console.log(`translations: ${Math.min(b + KO_BATCH, todo.length)} / ${todo.length}`);
  }
}
if (untranslated().length) pending = [...new Set([...pending, ...untranslated()])].sort((a, b) => a - b);

await save();
if (pending.length) {
  console.error(`Sentences still missing meanings or translations: ${pending.map((i) => i + 1).join(", ")}`);
  process.exit(1);
}
console.log(`${id}: ${sentences.length} sentences -> ${out}`);
