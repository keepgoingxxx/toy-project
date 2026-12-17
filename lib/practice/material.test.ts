import { describe, expect, test } from "vitest";

import { coverageGaps, meaningAt, type Meanings, selectionFor } from "./material";

const text = "Small tasks pile up when you put them off.";
const meanings: Meanings = {
  g: ["작은", "할 일", null, null, "~할 때", "당신이", null, "그것들을", null],
  ph: [
    [[2, 3], "쌓이다"],
    [[6, 8], "미루다"],
  ],
};

describe("단어 뜻", () => {
  test("단어를 누르면 그 단어의 이 문장 안에서의 뜻을 문장 부호 없이 보여 준다", () => {
    expect(meaningAt("I know so many.", { g: ["나", "알다", "아주", "많은 (사람)"], ph: [] }, 3)).toEqual({
      label: "many",
      meaning: "많은 (사람)",
    });
  });

  test("숙어에 속한 단어를 누르면 숙어 전체가 선택되고 숙어 뜻이 나온다", () => {
    expect(selectionFor(meanings, 3)).toEqual([2, 3]);
    expect(meaningAt(text, meanings, 3)).toEqual({ label: "pile up", meaning: "쌓이다" });
  });

  test("떨어진 숙어는 사이를 …로 표시한다", () => {
    expect(selectionFor(meanings, 8)).toEqual([6, 8]);
    expect(meaningAt(text, meanings, 8)).toEqual({ label: "put … off", meaning: "미루다" });
  });

  test("숙어에 속하지 않은 단어는 그 단어만 선택된다", () => {
    expect(selectionFor(meanings, 7)).toEqual([7]);
  });
});

describe("coverageGaps", () => {
  test("모든 단어에 뜻이나 숙어 뜻이 있으면 빈 목록이다", () => {
    expect(coverageGaps(text, meanings)).toEqual([]);
  });

  test("뜻이 없는 단어의 번호를 알려 준다", () => {
    expect(coverageGaps(text, { g: [...meanings.g.slice(0, 7), null, null], ph: [[[2, 3], "쌓이다"]] })).toEqual([6, 7, 8]);
  });
});
