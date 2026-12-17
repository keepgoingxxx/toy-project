// Setup-only tool: transcribe a public YouTube video with the Gemini API and
// write a timed SRT draft for human review. The app never calls this or Gemini.
// See docs/decisions/caption-source.md.
//
// Usage:
//   bun scripts/transcribe-captions.ts --list-models
//   bun scripts/transcribe-captions.ts <youtube-video-id>:<duration-seconds> [...]
//
// The video is sent in one-minute clips so that on-screen text is not mistaken
// for speech and timestamps stay tight. Reads GEMINI_API_KEY and GEMINI_MODEL
// (default gemini-3.5-flash) from the environment;
// Bun loads .env.local automatically. Output: data/captions/<id>.srt

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { type Cue, parseSrt } from "../lib/practice/srt";

const API = "https://generativelanguage.googleapis.com/v1beta";
const OUT_DIR = path.join(process.cwd(), "data", "captions");

const key = process.env.GEMINI_API_KEY;
if (!key) {
  console.error("GEMINI_API_KEY is not set (put it in .env.local).");
  process.exit(1);
}

async function call(urlPath: string, init?: RequestInit) {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(`${API}/${urlPath}`, {
      ...init,
      headers: { "content-type": "application/json", "x-goog-api-key": key!, ...init?.headers },
    });
    const body = await res.text();
    if (res.ok) return JSON.parse(body);
    // Overloaded, flaky, or over the per-minute quota: wait and retry.
    // A daily quota keeps failing and gives up after the last attempt.
    if ((res.status === 429 || res.status === 500 || res.status === 503) && attempt < 4) {
      const wait = res.status === 429 ? 65 : attempt * 15;
      console.warn(`  Gemini ${res.status}, retrying in ${wait}s`);
      await new Promise((r) => setTimeout(r, wait * 1000));
      continue;
    }
    throw new Error(`Gemini ${res.status}: ${body.slice(0, 500)}`);
  }
}

const WINDOW = 60; // seconds per request; short clips give tighter timestamps
const OVERLAP = 5; // extra seconds on both sides so a cue at a window edge is heard whole

const prompt = (from: number, to: number) => `Transcribe verbatim, in English, only the words actually spoken aloud in this clip of the video. Ignore text that only appears on screen.
Rules:
- Write exactly what is said, including contractions as spoken (e.g. "doesn't" vs "does not"). Do not paraphrase, summarize, or fix grammar.
- Omit sound descriptions such as [Music] or (Laughter), and omit speaker labels.
- Split into short caption cues of one sentence or clause each.
- Output only SRT. Timestamps are HH:MM:SS,mmm relative to the full video: this clip covers ${from} to ${to} seconds of the video.`;

async function transcribeClip(videoId: string, model: string, from: number, to: number) {
  const data = await call(`models/${model}:generateContent`, {
    method: "POST",
    body: JSON.stringify({
      contents: [
        {
          parts: [
            {
              fileData: { fileUri: `https://www.youtube.com/watch?v=${videoId}` },
              videoMetadata: { startOffset: `${from}s`, endOffset: `${to}s` },
            },
            { text: prompt(from, to) },
          ],
        },
      ],
      generationConfig: { temperature: 0 },
    }),
  });
  const text: string =
    data.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? "").join("") ?? "";
  const cues = parseSrt(text.replace(/^```\w*\n?|```\s*$/g, ""));
  // Some answers come back relative to the clip; shift them onto the video timeline.
  if (cues.length && cues.every((c) => c.end <= to - from + 1) && from > 0 && cues[0].start < from - OVERLAP) {
    return cues.map((c) => ({ ...c, start: c.start + from, end: c.end + from }));
  }
  return cues;
}

const CONCURRENCY = 2;

async function transcribe(videoId: string, model: string, duration: number): Promise<Cue[]> {
  const starts = Array.from({ length: Math.ceil(duration / WINDOW) }, (_, i) => i * WINDOW);
  const clips: Cue[][] = new Array(starts.length);
  let next = 0;
  const worker = async () => {
    while (next < starts.length) {
      const i = next++;
      const at = starts[i];
      const from = Math.max(0, at - OVERLAP);
      const to = Math.min(duration, at + WINDOW + OVERLAP);
      // Finished clips are kept in a temp file so a rerun after a failure costs no quota.
      const cache = path.join(tmpdir(), `transcribe-${videoId}-${model}-${at}.json`);
      let clip: Cue[] = await readFile(cache, "utf8").then(JSON.parse, () => []);
      for (let attempt = 0; attempt < 3 && clip.length === 0; attempt++) {
        clip = await transcribeClip(videoId, model, from, to);
      }
      await writeFile(cache, JSON.stringify(clip));
      clips[i] = clip.filter((c) => c.start >= at && c.start < at + WINDOW);
      console.log(`  ${at}s-${to}s: ${clip.length} cues`);
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  return clips.reduce<Cue[]>((all, clip) => [...all, ...dropRepeatedStart(all.at(-1), clip)], []);
}

const norm = (w: string) => w.toLowerCase().replace(/[^a-z0-9]/g, "");

// Two clips can both transcribe the words spoken around their shared edge.
// When the next clip opens with words the previous cue ended on, keep them once.
function dropRepeatedStart(prev: Cue | undefined, clip: Cue[]): Cue[] {
  const [first, ...rest] = clip;
  if (!prev || !first) return clip;
  const tail = prev.text.split(/\s+/).map(norm);
  const head = first.text.split(/\s+/);
  for (let k = Math.min(tail.length, head.length); k >= 3; k--) {
    if (tail.slice(-k).join(" ") === head.slice(0, k).map(norm).join(" ")) {
      const text = head.slice(k).join(" ");
      return text ? [{ ...first, start: Math.max(first.start, prev.end), text }, ...rest] : rest;
    }
  }
  return clip;
}

function problems(cues: Cue[]) {
  const out: string[] = [];
  cues.forEach((c, i) => {
    const words = c.text.split(/\s+/).length;
    if (c.end <= c.start) out.push(`cue ${i + 1}: end <= start`);
    else if ((c.end - c.start) / words < 0.12) out.push(`cue ${i + 1}: ${words} words in ${(c.end - c.start).toFixed(1)}s`);
    const prev = cues[i - 1];
    if (prev && c.start < prev.end - 0.05) out.push(`cue ${i + 1}: overlaps previous`);
  });
  return out;
}

function srtTime(seconds: number) {
  const ms = Math.max(0, Math.round(seconds * 1000));
  const pad = (n: number, w = 2) => String(n).padStart(w, "0");
  return `${pad(Math.floor(ms / 3_600_000))}:${pad(Math.floor(ms / 60_000) % 60)}:${pad(
    Math.floor(ms / 1000) % 60,
  )},${pad(ms % 1000, 3)}`;
}

function toSrt(cues: Cue[]) {
  return cues
    .map((c, i) => `${i + 1}\n${srtTime(c.start)} --> ${srtTime(c.end)}\n${c.text.trim()}\n`)
    .join("\n");
}

const args = process.argv.slice(2);

if (args[0] === "--list-models") {
  const data = await call("models?pageSize=200");
  for (const m of data.models ?? []) {
    if (m.supportedGenerationMethods?.includes("generateContent")) console.log(m.name);
  }
  process.exit(0);
}

if (args.length === 0) {
  console.error("Usage: bun scripts/transcribe-captions.ts <video-id>:<seconds> [...] | --list-models");
  process.exit(1);
}

const model = process.env.GEMINI_MODEL ?? "gemini-3.5-flash";

await mkdir(OUT_DIR, { recursive: true });
for (const arg of args) {
  const [id, seconds] = arg.split(":");
  if (!id || !Number(seconds)) throw new Error(`Expected <video-id>:<seconds>, got ${arg}`);
  const cues = await transcribe(id, model, Number(seconds));
  const file = path.join(OUT_DIR, `${id}.srt`);
  await writeFile(file, toSrt(cues));
  for (const p of problems(cues)) console.warn(`${id}: ${p}`);
  console.log(`${id}: ${cues.length} cues, last ends at ${srtTime(cues.at(-1)?.end ?? 0)} -> ${file}`);
}
