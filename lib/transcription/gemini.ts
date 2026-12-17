// Server-only Gemini client for user-added videos. The browser never calls
// Gemini and never sees the key. See docs/decisions/caption-source.md.

import type { Meanings } from "@/lib/practice/material";
import { parseSrt, type Cue } from "@/lib/practice/srt";

import { type GlossAnswer, toMeanings } from "./clips";

const API = "https://generativelanguage.googleapis.com/v1beta";

/** Every configured model has used up its daily free-tier quota. */
export class QuotaExhaustedError extends Error {
  constructor() {
    super("Gemini daily quota exhausted for every configured model");
  }
}

/** GEMINI_MODELS (comma separated, tried in order) or GEMINI_MODEL, default gemini-3.5-flash. */
function models() {
  const list = (process.env.GEMINI_MODELS ?? process.env.GEMINI_MODEL ?? "gemini-3.5-flash")
    .split(",")
    .map((m) => m.trim())
    .filter(Boolean);
  return list.length ? list : ["gemini-3.5-flash"];
}

// Models whose daily quota ran out, per UTC day (the free tier resets daily).
let exhaustedDay = "";
const exhausted = new Set<string>();
function markExhausted(model: string) {
  const today = new Date().toISOString().slice(0, 10);
  if (today !== exhaustedDay) {
    exhausted.clear();
    exhaustedDay = today;
  }
  exhausted.add(model);
}
const usable = () => {
  if (new Date().toISOString().slice(0, 10) !== exhaustedDay) exhausted.clear();
  return models().filter((m) => !exhausted.has(m));
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Calls generateContent, falling back to the next model when one's daily quota is gone. */
async function generate(body: unknown): Promise<string> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error("GEMINI_API_KEY is not set");
  for (const model of usable()) {
    for (let attempt = 1; ; attempt++) {
      const res = await fetch(`${API}/models/${model}:generateContent`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify(body),
      });
      const text = await res.text();
      if (res.ok) {
        const data = JSON.parse(text);
        return data.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? "").join("") ?? "";
      }
      if (res.status === 429 && /PerDay/i.test(text)) {
        markExhausted(model);
        break;
      }
      // Over the per-minute quota, overloaded, or flaky: wait and retry.
      if ((res.status === 429 || res.status === 500 || res.status === 503) && attempt < 4) {
        await sleep((res.status === 429 ? 65 : attempt * 15) * 1000);
        continue;
      }
      throw new Error(`Gemini ${res.status}: ${text.slice(0, 300)}`);
    }
  }
  throw new QuotaExhaustedError();
}

const transcribePrompt = (from: number, to: number) => `Transcribe verbatim, in English, only the words actually spoken aloud in this clip of the video. Ignore text that only appears on screen.
Rules:
- Write exactly what is said, including contractions as spoken (e.g. "doesn't" vs "does not"). Do not paraphrase, summarize, or fix grammar.
- Omit sound descriptions such as [Music] or (Laughter), and omit speaker labels.
- Split into short caption cues of one sentence or clause each.
- If nothing is spoken in English, output nothing.
- Output only SRT. Timestamps are HH:MM:SS,mmm relative to the full video: this clip covers ${from} to ${to} seconds of the video.`;

/** Transcribes [from, to] seconds of a public YouTube video. Timestamps may come back clip-relative. */
export async function transcribeClip(videoId: string, from: number, to: number): Promise<Cue[]> {
  const text = await generate({
    contents: [
      {
        parts: [
          {
            fileData: { fileUri: `https://www.youtube.com/watch?v=${videoId}` },
            videoMetadata: { startOffset: `${from}s`, endOffset: `${to}s` },
          },
          { text: transcribePrompt(from, to) },
        ],
      },
    ],
    generationConfig: { temperature: 0 },
  });
  // A malformed answer throws rather than passing for a silent minute; the job
  // fails and a retry asks for this clip again.
  return parseSrt(text.replace(/^```\w*\n?|```\s*$/g, ""));
}

const GLOSS_SCHEMA = {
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
              properties: { words: { type: "array", items: { type: "integer" } }, meaning: { type: "string" } },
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

const GLOSS_PROMPT = `You write glosses for Korean learners of English who are practicing listening dictation.
For each English sentence below, the words are numbered from 0. Give the Korean meaning that each word has in THIS sentence.
- First find idioms and multi-word expressions whose meaning is not the sum of their words (phrasal verbs like "put off", fixed phrases like "a lot of", "kind of", "hold tight"). Put each in "phrases" with the word numbers it covers (they may be separated, like "knock it on the head" or "put ... off") and one short Korean meaning for the whole expression.
- Then put every remaining word in "words" with a short Korean meaning in context. Every word number must appear exactly once, either in one phrase or in "words".
- Keep meanings short (a few Korean words). For function words, say their role briefly, e.g. "그 (관사)", "~하지 않는다 (does not)". For names, give the reading and what it is, e.g. "솔로몬 (사람 이름)".
Return JSON only.`;

/** In-context Korean meanings for each sentence, in one request. Words left without a meaning stay null. */
export async function glossSentences(texts: string[]): Promise<Meanings[]> {
  const listing = texts
    .map((text, index) => `Sentence ${index}: ${text}\n${text.split(" ").map((w, i) => `${i}=${w}`).join("  ")}`)
    .join("\n\n");
  const text = await generate({
    contents: [{ parts: [{ text: `${GLOSS_PROMPT}\n\n${listing}` }] }],
    generationConfig: { temperature: 0, responseMimeType: "application/json", responseSchema: GLOSS_SCHEMA },
  });
  let answers: GlossAnswer[] = [];
  try {
    answers = (JSON.parse(text) as { sentences: GlossAnswer[] }).sentences ?? [];
  } catch {
    // A cut-off answer leaves every word in this batch without a meaning; the caller retries gaps.
  }
  return texts.map((t, index) => toMeanings(t, answers.find((a) => a.index === index)));
}
