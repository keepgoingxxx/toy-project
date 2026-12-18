import { describe, expect, test } from "vitest";

import type { PracticeSentence } from "@/lib/practice/material";

import { type ClipAnswer, clipCount, clipRange, clipSentences, joinClips } from "./clips";

const answer = (sentences: Partial<ClipAnswer["sentences"][number]>[]): ClipAnswer => ({
  sentences: sentences.map((s) => ({ start: 0, end: 1, ko: "", words: [], phrases: [], ...s })),
});
const w = (text: string) => text.split(" ").map((word) => ({ w: word, m: `뜻:${word}` }));

describe("구간 나누기", () => {
  test("서버는 브라우저가 알려 준 길이와 상관없이 처음 10분까지만 전사한다", () => {
    expect(clipCount(589)).toBe(11);
    expect(clipCount(61)).toBe(2);
    expect(clipCount(45)).toBe(2);
    expect(clipCount(15)).toBe(1);
    expect(clipCount(3600)).toBe(11);
    expect(clipRange(10, 3600)).toEqual({ at: 560, until: 600, from: 555, to: 600 });
  });

  test("첫 구간은 20초, 둘째는 20~80초, 그 뒤는 1분 구간을 앞 5초, 뒤 10초 겹쳐 보낸다", () => {
    expect(clipRange(0, 589)).toEqual({ at: 0, until: 20, from: 0, to: 30 });
    expect(clipRange(1, 589)).toEqual({ at: 20, until: 80, from: 15, to: 90 });
    expect(clipRange(3, 589)).toEqual({ at: 140, until: 200, from: 135, to: 210 });
    expect(clipRange(10, 589)).toEqual({ at: 560, until: 589, from: 555, to: 589 });
  });
});

describe("clipSentences", () => {
  test("단어와 뜻을 문장 텍스트와 단어 뜻으로 바꾸고 한글 해석을 붙인다", () => {
    const [s] = clipSentences(
      answer([
        {
          start: 181,
          end: 184,
          ko: "그것을 미루다",
          words: [
            { w: "Put", m: "" },
            { w: "it", m: "그것" },
            { w: "off.", m: "" },
          ],
          phrases: [{ words: [0, 2], meaning: "미루다" }],
        },
      ]),
      3,
      589,
    );
    expect(s).toEqual({
      text: "Put it off.",
      start: 181,
      end: 184,
      ko: "그것을 미루다",
      meanings: { g: [null, "그것", null], ph: [[[0, 2], "미루다"]] },
    });
  });

  test("그 구간 안에서 시작하는 문장만 남기고 겹친 부분의 문장은 버린다", () => {
    const got = clipSentences(
      answer([
        { start: 196, end: 199, words: w("before") },
        { start: 220, end: 223, words: w("mine") },
        { start: 265, end: 268, words: w("after") },
      ]),
      4,
      589,
    );
    expect(got.map((s) => s.text)).toEqual(["mine"]);
  });

  test("구간 기준 시간으로 돌아온 문장은 영상 기준 시간으로 옮긴다", () => {
    const got = clipSentences(answer([{ start: 1, end: 3, words: w("early") }, { start: 20, end: 22, words: w("mine") }]), 4, 589);
    expect(got).toMatchObject([{ text: "mine", start: 215, end: 217 }]);
  });

  test("소리 설명과 빈 문장은 빼고, 공백이 든 토큰은 단어마다 나눈다", () => {
    const got = clipSentences(
      answer([
        { start: 10, end: 11, words: [{ w: "[Music]", m: "음악" }] },
        { start: 12, end: 14, words: [{ w: "a lot", m: "많이" }, { w: "(laughs)", m: "" }] },
      ]),
      0,
      589,
    );
    expect(got).toMatchObject([{ text: "a lot", meanings: { g: ["많이", "많이"], ph: [] } }]);
  });
});

describe("joinClips", () => {
  const s = (text: string, start: number): PracticeSentence => ({
    text,
    start,
    end: start + 2,
    ko: "",
    meanings: { g: text.split(" ").map(() => "x"), ph: [] },
  });

  test("두 구간이 함께 받아 적은 경계의 문장은 앞 구간 것만 남긴다", () => {
    const joined = joinClips([
      [s("Hello there.", 10), s("And then we went to the park.", 58.5)],
      [s("and then we went to the park", 59.8), s("It was fun.", 63)],
    ]);
    expect(joined.map((x) => x.text)).toEqual(["Hello there.", "And then we went to the park.", "It was fun."]);
  });

  test("한쪽이 경계 문장을 더 짧게 받아 적어도 한 번만 남긴다", () => {
    const joined = joinClips([[s("So I decided to reply to the spam email.", 58)], [s("decided to reply to the spam email.", 60.2)]]);
    expect(joined).toHaveLength(1);
  });

  test("시간이 지난 뒤 같은 표현을 반복하면 둘 다 유지한다", () => {
    expect(joinClips([[s("Yes.", 18)], [s("Yes.", 43)]])).toHaveLength(2);
  });

  test("겹치지 않는 문장은 순서대로 모두 남는다", () => {
    expect(joinClips([[s("One.", 1)], [], [s("Two.", 125)]]).map((x) => x.text)).toEqual(["One.", "Two."]);
  });
});

test("영상 종료 시점부터 시작하는 잘못된 문장을 버린다", () => {
  expect(clipSentences(answer([{ start: 20, end: 21, words: w("Late") }]), 0, 20)).toEqual([]);
});

test("잘못된 시각 하나가 다른 문장의 상대 시각 변환을 막지 않는다", () => {
  const rows = clipSentences(answer([
    { start: 6, end: 8, words: w("first") },
    { start: 14, end: 16, words: w("second") },
    { start: 30, end: 999, words: w("bad") },
  ]), 3, 589);
  expect(rows.slice(0, 2)).toMatchObject([{ start: 141, end: 143 }, { start: 149, end: 151 }]);
  expect(rows.every((row) => row.end <= 210)).toBe(true);
});

test("짧은 발화를 다음 문장까지 늘리지 않고 반올림 후 길이가 없는 구간은 제외한다", () => {
  const rows = clipSentences(answer([
    { start: 5, end: 5.2, words: w("Yes.") },
    { start: 5.2, end: 6, words: w("Go.") },
    { start: 8, end: 8.0001, words: w("noise") },
  ]), 0, 60);
  expect(rows).toMatchObject([{ start: 5, end: 5.2 }, { start: 5.2, end: 6 }]);
});
