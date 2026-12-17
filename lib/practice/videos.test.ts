import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, test } from "vitest";

import { coverageGaps } from "./material";
import { buildSentences } from "./sentences";
import { parseSrt } from "./srt";
import { formatDuration } from "./format-duration";
import { VIDEOS } from "./videos";

describe.each(VIDEOS.map((v) => [v.id, v] as const))("연습 영상 %s", (id, video) => {
  const srt = readFileSync(path.join(process.cwd(), "data", "captions", `${id}.srt`), "utf8");

  test("문장은 준비한 자막 파일의 처음부터 끝까지를 빠짐없이 순서대로 담는다", () => {
    const words = (texts: string[]) => texts.join(" ").split(/\s+/);
    const captionWords = words(parseSrt(srt).map((c) => c.text)).filter(
      (w) => !/^\[.*\]$|^\((laughter|applause|music)\)$/i.test(w),
    );
    expect(video.sentences.length).toBeGreaterThan(0);
    expect(words(video.sentences.map((s) => s.text))).toEqual(
      words(buildSentences(parseSrt(srt)).map((s) => s.text)),
    );
    expect(words(video.sentences.map((s) => s.text)).length).toBeGreaterThanOrEqual(captionWords.length * 0.98);
  });

  test("문장 구간은 순서대로 이어지고 영상 길이 안에 있다", () => {
    video.sentences.forEach((s, i) => {
      expect(s.end).toBeGreaterThan(s.start);
      expect(s.end).toBeLessThanOrEqual(video.durationSec);
      if (i > 0) expect(s.start).toBeGreaterThanOrEqual(video.sentences[i - 1].end - 0.05);
    });
  });

  test("소리 설명은 문장에 남지 않는다", () => {
    for (const s of video.sentences) expect(s.text).not.toMatch(/\[[^\]]*\]|\((laughter|applause|music)\)/i);
  });

  test("모든 문장의 모든 단어에 그 문장 안에서의 뜻이 있다", () => {
    const missing = video.sentences.flatMap((s, i) =>
      coverageGaps(s.text, s.meanings).map((w) => `${i + 1}:${s.text.split(" ")[w]}`),
    );
    expect(missing).toEqual([]);
  });

  test("모든 문장에 한글 해석이 있다", () => {
    expect(video.sentences.filter((s) => !s.ko.trim()).map((s) => s.text)).toEqual([]);
  });
});

test("영상 길이는 분:초로 보여 준다", () => {
  expect(formatDuration(589)).toBe("9:49");
  expect(formatDuration(61)).toBe("1:01");
});
