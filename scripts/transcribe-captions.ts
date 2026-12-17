// Setup-only tool: transcribe a public YouTube video with the Gemini API and
// write a timed SRT draft for human review. The app never calls this or Gemini.
// See docs/decisions/caption-source.md.
//
// Usage:
//   bun scripts/transcribe-captions.ts --list-models
//   bun scripts/transcribe-captions.ts <youtube-video-id> [...more ids]
//
// Reads GEMINI_API_KEY (and optional GEMINI_MODEL) from the environment;
// Bun loads .env.local automatically. Output: data/captions/<id>.srt

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const API = "https://generativelanguage.googleapis.com/v1beta";
const OUT_DIR = path.join(process.cwd(), "data", "captions");

const key = process.env.GEMINI_API_KEY;
if (!key) {
  console.error("GEMINI_API_KEY is not set (put it in .env.local).");
  process.exit(1);
}

async function call(urlPath: string, init?: RequestInit) {
  const res = await fetch(`${API}/${urlPath}`, {
    ...init,
    headers: {
      "content-type": "application/json",
      "x-goog-api-key": key!,
      ...init?.headers,
    },
  });
  const body = await res.text();
  if (!res.ok) throw new Error(`Gemini ${res.status}: ${body.slice(0, 500)}`);
  return JSON.parse(body);
}

type Cue = { start: number; end: number; text: string };

const PROMPT = `Transcribe every word spoken in this video, from the very beginning to the very end, verbatim in English.
Rules:
- Write exactly what is said, including contractions as spoken (e.g. "doesn't" vs "does not"). Do not paraphrase, summarize, or fix grammar.
- Omit sound descriptions such as [Music] or [Applause], and omit speaker labels.
- Split into short caption cues of one sentence or clause each (roughly 3-15 words).
- Output only SRT. Timestamps are HH:MM:SS,mmm measured from the start of the video and must match when each cue is actually spoken. Cues must be in order and must not overlap.`;

function parseTime(t: string) {
  const m = t.trim().match(/^(?:(\d+):)?(\d+):(\d+)[,.](\d+)$/);
  if (!m) throw new Error(`Bad timestamp: ${t}`);
  return (+(m[1] ?? 0)) * 3600 + +m[2] * 60 + +m[3] + +m[4].padEnd(3, "0").slice(0, 3) / 1000;
}

export function parseSrt(srt: string): Cue[] {
  return srt
    .replace(/\r/g, "")
    .replace(/^```\w*\n?|```\s*$/g, "")
    .split(/\n\s*\n/)
    .map((block) => block.trim().split("\n"))
    .filter((lines) => lines.some((l) => l.includes("-->")))
    .map((lines) => {
      const i = lines.findIndex((l) => l.includes("-->"));
      const [start, end] = lines[i].split("-->").map(parseTime);
      return { start, end, text: lines.slice(i + 1).join(" ").trim() };
    })
    .filter((c) => c.text);
}

function problems(cues: Cue[]) {
  const out: string[] = [];
  cues.forEach((c, i) => {
    if (c.end <= c.start) out.push(`cue ${i + 1}: end <= start`);
    const prev = cues[i - 1];
    if (prev && c.start < prev.end) out.push(`cue ${i + 1}: overlaps previous`);
    if (prev && c.start - prev.end > 20) out.push(`cue ${i + 1}: ${Math.round(c.start - prev.end)}s gap`);
  });
  return out;
}

async function transcribe(videoId: string, model: string): Promise<Cue[]> {
  const data = await call(`models/${model}:generateContent`, {
    method: "POST",
    body: JSON.stringify({
      contents: [
        {
          parts: [
            { fileData: { fileUri: `https://www.youtube.com/watch?v=${videoId}` } },
            { text: PROMPT },
          ],
        },
      ],
      generationConfig: { temperature: 0 },
    }),
  });
  const text = data.candidates?.[0]?.content?.parts
    ?.map((p: { text?: string }) => p.text ?? "")
    .join("");
  if (!text) throw new Error(`Empty response: ${JSON.stringify(data).slice(0, 500)}`);
  return parseSrt(text);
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
  console.error("Usage: bun scripts/transcribe-captions.ts <video-id> [...] | --list-models");
  process.exit(1);
}

const model = process.env.GEMINI_MODEL;
if (!model) {
  console.error("Set GEMINI_MODEL (pick one from --list-models).");
  process.exit(1);
}

await mkdir(OUT_DIR, { recursive: true });
for (const id of args) {
  const cues = await transcribe(id, model);
  const file = path.join(OUT_DIR, `${id}.srt`);
  await writeFile(file, toSrt(cues));
  for (const p of problems(cues)) console.warn(`${id}: ${p}`);
  console.log(`${id}: ${cues.length} cues, last ends at ${srtTime(cues.at(-1)?.end ?? 0)} -> ${file}`);
}
