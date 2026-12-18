import { expect, test } from "vitest";
import { parseTrim, segment, zeroTrim } from "./segment";
import { VIDEOS } from "./videos";

test("기본 영상의 모든 문장을 영상 범위 안에서 재생하고 인접 문장을 침범하지 않는다", () => {
  for (const video of VIDEOS) {
    video.sentences.forEach((s, i, rows) => {
      const { start, end } = segment(video, i, 0, zeroTrim);
      expect(start).toBeLessThanOrEqual(s.start);
      expect(end).toBeGreaterThanOrEqual(s.end);
      expect(start).toBeGreaterThanOrEqual(Math.min(s.start, rows[i - 1]?.end ?? 0));
      expect(end).toBeLessThanOrEqual(Math.max(s.end, rows[i + 1]?.start ?? video.durationSec));
    });
  }
});

test("앞과 뒤를 독립 보정하고 영상 밖이나 역전된 구간을 방지한다", () => {
  const v = VIDEOS[1];
  const base = segment(v, 1, 0, zeroTrim);
  const adjusted = segment(v, 1, 0, { start: -2, end: 1 });
  expect(adjusted.start).toBeCloseTo(base.start - 0.2);
  expect(adjusted.end).toBeCloseTo(base.end + 0.1);
  const tiny = { ...v, durationSec: 1, sentences: [{ ...v.sentences[0], start: 0, end: 1 }] };
  expect(segment(tiny, 0, 0, { start: -3, end: 2 })).toEqual({ start: 0, end: 1 });
  expect(segment(tiny, 0, 0, { start: 20, end: -20 })).toEqual({ start: 0.75, end: 1 });
});

test("손상되거나 허용 범위를 벗어난 보정값은 무시한다", () => {
  expect(parseTrim("{")).toEqual(zeroTrim);
  expect(parseTrim('{"start":21,"end":0}')).toEqual(zeroTrim);
});
