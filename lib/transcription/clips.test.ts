import { describe, expect, test } from "vitest";

import { clipCount, clipRange, mergeClips, ownCues, toMeanings } from "./clips";

describe("구간 나누기", () => {
  test("서버는 브라우저가 알려 준 길이와 상관없이 처음 10분까지만 전사한다", () => {
    expect(clipCount(589)).toBe(10);
    expect(clipCount(61)).toBe(2);
    expect(clipCount(3600)).toBe(10);
    expect(clipRange(9, 3600)).toEqual({ at: 540, from: 535, to: 600 });
  });

  test("1분 구간을 앞뒤 5초씩 겹쳐 보낸다", () => {
    expect(clipRange(0, 589)).toEqual({ at: 0, from: 0, to: 65 });
    expect(clipRange(3, 589)).toEqual({ at: 180, from: 175, to: 245 });
    expect(clipRange(9, 589)).toEqual({ at: 540, from: 535, to: 589 });
  });

  test("겹친 부분의 자막은 그 구간 자기 몫만 남긴다", () => {
    const cues = [
      { start: 176, end: 179, text: "before" },
      { start: 181, end: 183, text: "mine" },
      { start: 241, end: 243, text: "after" },
    ];
    expect(ownCues(cues, 3, 589).map((c) => c.text)).toEqual(["mine"]);
  });

  test("구간 기준 시간으로 돌아온 자막은 영상 기준 시간으로 옮긴다", () => {
    const cues = [
      { start: 1, end: 4, text: "a" },
      { start: 10, end: 12, text: "b" },
    ];
    // 175s + 1s lands in the overlap and is dropped; 175s + 10s is this clip's own.
    expect(ownCues(cues, 3, 589)).toEqual([{ start: 185, end: 187, text: "b" }]);
  });

  test("두 구간이 함께 받아 적은 경계의 말은 한 번만 남긴다", () => {
    const merged = mergeClips([
      [{ start: 55, end: 60, text: "and then we went to the park" }],
      [{ start: 60, end: 63, text: "went to the park and played" }],
    ]);
    expect(merged.map((c) => c.text)).toEqual(["and then we went to the park", "and played"]);
  });
});

describe("toMeanings", () => {
  test("숙어와 단어 뜻을 나누고 범위를 벗어난 번호는 버린다", () => {
    const m = toMeanings("put it off now", {
      index: 0,
      phrases: [{ words: [0, 2], meaning: "미루다" }],
      words: [
        { word: 1, meaning: "그것" },
        { word: 3, meaning: "지금" },
        { word: 9, meaning: "없음" },
      ],
    });
    expect(m).toEqual({ g: [null, "그것", null, "지금"], ph: [[[0, 2], "미루다"]] });
  });

  test("답이 없으면 모든 단어가 빈 뜻이다", () => {
    expect(toMeanings("hi there", undefined)).toEqual({ g: [null, null], ph: [] });
  });
});
