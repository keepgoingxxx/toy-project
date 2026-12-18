import { expect, test } from "vitest";
import { reviewedTiming } from "./reviewed-timing";
import { findVideo } from "./videos";

test("기본 영상의 오차가 큰 초반·중간·마지막 구간을 유지한다", () => {
  const talk = findVideo("eIho2S0ZahI")!.sentences;
  expect(talk[1]).toMatchObject({ start: 16.07, end: 17.634 });
  expect(talk[118]).toMatchObject({ start: 462.509, end: 465.58 });
  expect(talk.at(-1)).toMatchObject({ start: 589.254, end: 590.386 });
  expect(findVideo("_QdPW8JrYzQ")!.sentences[65]).toMatchObject({ start: 287.945, end: 292.069 });
});

test("기존 영상에만 보정을 적용하고 재분석한 자막과 다음 구간은 보호한다", () => {
  const id = "6Af6b_wyiwI";
  const rows = [[17.5,23],[23.5,29.5],[30,36.5],[37.5,43.5],[44,47.5],[48.5,53.5],
    [53.5,58.5],[59.5,63],[63.5,69.5],[70,75.5],[76,79.5],[80,82],[83,86]]
    .map(([start, end], i) => ({ start, end, text: String(i), meanings: { g: [], ph: [] }, ko: "" }));
  const result = reviewedTiming(id, rows);
  expect(result[6]).toMatchObject({ start: 53.929, end: 59.792 });
  expect(result[12]).toBe(rows[12]);
  expect(rows[6].end).toBe(58.5);
  expect(result.map((r) => r.text)).toEqual(rows.map((r) => r.text));
  result.forEach((r,i) => expect(r.start).toBeGreaterThanOrEqual(result[i-1]?.end ?? 0));
  expect(reviewedTiming("other", rows)).toBe(rows);
  rows[0].start = 17.6;
  expect(reviewedTiming(id, rows)).toBe(rows);
});
