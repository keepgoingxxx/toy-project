// @vitest-environment node
import { test, expect, vi, afterEach } from "vitest";
import { analyze, wordInfo, matchWords } from "./sync-api";
import { wav } from "./sync-audio";
import { estimate, overlay, safeChanges, windows } from "@/lib/practice/sync-plan";
import { findVideo } from "@/lib/practice/videos";

const lines = [
  { text: "Don't go.", start: 10, end: 12 },
  { text: "Hey!", start: 12, end: 13 },
];
const change = { index: 0, text: lines[0].text, edges: [10.1, 10.5, 10.6, 11.85] };
const win = { from: 8, to: 16, ids: [0, 1] };
const annotations = [
  ["Do", "2.100s", "2.20s"],
  ["n't", "2.20s", "2.5s"],
  ["go", "2.6s", "3.85s"],
].map(([text, start_offset, end_offset]) => ({ type: "word_info", text, start_offset, end_offset }));
afterEach(() => vi.unstubAllGlobals());
test("Transcribe 단어 시각은 영상 절대 시각으로 환산하며 축약어를 보존한다", async () => {
  const fetch = vi.fn().mockResolvedValue(Response.json({ steps: [{ content: [{ annotations }] }] }));
  vi.stubGlobal("fetch", fetch);
  const file = new File([wav(new Float32Array(16 * 16000), 8, 16)], "input.wav", { type: "audio/wav" });
  const result = await analyze("private", "gemini-transcribe-1", "testvideo01", lines, 16, win, file);
  expect(result).toEqual([change]);
  const [url, init] = fetch.mock.calls[0];
  expect(url).toMatch(/interactions$/);
  expect(init.headers["x-goog-api-key"]).toBe("private");
  expect(init.body).not.toContain("private");
  expect(JSON.parse(init.body).generation_config.transcription_config.mode.timestamp_granularities).toEqual([
    "word",
  ]);
});
test("반복되거나 누락된 단어는 임의로 맞추지 않는다", () => {
  const words = wordInfo(annotations, 8);
  expect(matchWords(lines, win, [...words, ...words], 16)).toEqual([]);
  expect(matchWords(lines, win, words.slice(1), 16)).toEqual([]);
});
test("Flash는 선택한 모델만 호출하고 잘못 들은 문장을 제외한다", async () => {
  const reply = [
    { id: 0, heard: "Don't go!", edges: change.edges },
    { id: 1, heard: "Yes", edges: [12.5, 13] },
  ];
  const fetch = vi
    .fn()
    .mockResolvedValue(
      Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(reply) }] } }] }),
    );
  vi.stubGlobal("fetch", fetch);
  expect(await analyze("fake", "gemini-3.8-flash", "testvideo01", lines, 16, win)).toEqual([change]);
  expect(fetch.mock.calls[0][0]).toContain("gemini-3.8-flash:generateContent");
  expect(fetch).toHaveBeenCalledTimes(1);
});
test("한도 초과 시 자동 재시도나 다른 키로 전환하지 않는다", async () => {
  const fetch = vi.fn().mockResolvedValue(new Response("sensitive", { status: 429 }));
  vi.stubGlobal("fetch", fetch);
  await expect(analyze("fake", "gemini-3.5-flash-lite", "testvideo01", lines, 16, win)).rejects.toThrow(
    "사용량",
  );
  expect(fetch).toHaveBeenCalledTimes(1);
});
test("기존 문장과 겹치는 변경, 대본 변경, 과도한 이동은 반영하지 않는다", () => {
  const invalid = [
    { ...change, edges: [10, 10.5, 11, 12.1] },
    { ...change, text: "Other" },
    { ...change, edges: [6, 7, 7, 8] },
  ];
  for (const row of invalid) {
    expect(overlay(lines, [row], 16)).toBeNull();
    expect(safeChanges(lines, [row], 16)).toEqual([]);
  }
  expect(overlay(lines, [change], 16)?.[0].start).toBe(10.1);
  expect(lines[0].start).toBe(10);
});
test("TED 한 편을 누락 없이 나누고 중복 음성도 견적에 포함한다", () => {
  const video = findVideo("eIho2S0ZahI")!;
  for (const model of ["gemini-transcribe-1", "gemini-3.8-flash"] as const) {
    const audio = model === "gemini-transcribe-1";
    const jobs = windows(video.sentences, video.durationSec, audio);
    expect(jobs.flatMap((w) => w.ids)).toEqual(video.sentences.map((_, i) => i));
    expect(
      jobs.every((w) => w.from >= 0 && w.to <= video.durationSec && w.to - w.from <= (audio ? 28 : 60)),
    ).toBe(true);
    const seconds = jobs.reduce((sum, w) => sum + w.to - w.from, 0);
    const words = video.sentences.reduce((n, l) => n + l.text.split(/\s+/).length, 0);
    const price = estimate(model, seconds, words, jobs.length, Date.UTC(2026, 11, 22));
    expect(price).toBeGreaterThan(0);
    console.info("TED", model, video.sentences.length, jobs.length, seconds, price);
  }
});
