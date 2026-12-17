import { describe, expect, test } from "vitest";

import { buildSentences } from "./sentences";
import { parseSrt } from "./srt";

describe("parseSrt", () => {
  test("자막 줄마다 시작·끝 시간과 텍스트를 읽는다", () => {
    const srt = `1
00:00:13,380 --> 00:00:16,666
A few years ago,
I got one of those spam emails.

2
00:01:02,500 --> 00:01:04,000
I know.
`;
    expect(parseSrt(srt)).toEqual([
      { start: 13.38, end: 16.666, text: "A few years ago, I got one of those spam emails." },
      { start: 62.5, end: 64, text: "I know." },
    ]);
  });
});

describe("buildSentences", () => {
  test("문장 중간에서 끊긴 자막 줄은 이어 붙여 한 문장으로 만든다", () => {
    const cues = [
      { start: 17, end: 20, text: "And it got through my filter. I'm not sure how," },
      { start: 20, end: 25, text: "but it turned up in my inbox." },
    ];
    expect(buildSentences(cues).map((s) => s.text)).toEqual([
      "And it got through my filter.",
      "I'm not sure how, but it turned up in my inbox.",
    ]);
  });

  test("문장 구간은 첫 단어가 들리는 때부터 마지막 단어가 끝나는 때까지다", () => {
    const cues = [
      { start: 10, end: 14, text: "One two. Three four" },
      { start: 15, end: 17, text: "five six." },
    ];
    const [first, second] = buildSentences(cues);
    expect(first.start).toBe(10);
    expect(first.end).toBeGreaterThan(11);
    expect(first.end).toBeLessThan(13);
    expect(second.start).toBeCloseTo(first.end);
    expect(second.end).toBe(17);
  });

  test("소리 설명과 말하는 사람 표시는 문장에서 뺀다", () => {
    const cues = [
      { start: 0, end: 3, text: "[Music]" },
      { start: 3, end: 6, text: "JAMES: I know. (Laughter)" },
      { start: 6, end: 9, text: ">> It went like this. [Applause]" },
    ];
    expect(buildSentences(cues).map((s) => s.text)).toEqual(["I know.", "It went like this."]);
  });

  test("말의 일부인 괄호와 콜론은 남긴다", () => {
    const cues = [
      { start: 0, end: 3, text: "Lawyer: Gummy Bear." },
      { start: 3, end: 6, text: '"I SHOT THE SHERIFF (BUT I DID NOT SHOOT THE DEPUTY)"' },
    ];
    expect(buildSentences(cues).map((s) => s.text)).toEqual([
      "Lawyer: Gummy Bear.",
      '"I SHOT THE SHERIFF (BUT I DID NOT SHOOT THE DEPUTY)"',
    ]);
  });

  test("닫는 따옴표가 붙은 마침표에서도 문장이 끝난다", () => {
    const cues = [{ start: 0, end: 4, text: 'He said, "Dear James." And the game was afoot.' }];
    expect(buildSentences(cues).map((s) => s.text)).toEqual([
      'He said, "Dear James."',
      "And the game was afoot.",
    ]);
  });

  test("25단어가 넘는 문장은 가운데에 가까운 쉼표에서 나눈다", () => {
    const text =
      "Legal is fizzy cola bottle and claim is peanut candy and documents are jelly beans, and western union is a giant gummy lizard that we will use from now on.";
    const sentences = buildSentences([{ start: 0, end: 10, text }]);
    expect(sentences.map((s) => s.text)).toEqual([
      "Legal is fizzy cola bottle and claim is peanut candy and documents are jelly beans,",
      "and western union is a giant gummy lizard that we will use from now on.",
    ]);
    expect(sentences[0].end).toBeCloseTo(sentences[1].start);
  });

  test("쉼표가 없는 긴 문장은 가운데에 가까운 접속사 앞에서 나눈다", () => {
    const text =
      "I am trying to raise the balance for the lawyer so that he can submit all the needed legal documents to the bank for the claim process to start.";
    expect(buildSentences([{ start: 0, end: 10, text }]).map((s) => s.text)).toEqual([
      "I am trying to raise the balance for the lawyer",
      "so that he can submit all the needed legal documents to the bank for the claim process to start.",
    ]);
  });

  test("닫는 따옴표 뒤에 대문자로 새 말이 시작되면 문장을 나눈다", () => {
    const cues = [{ start: 0, end: 6, text: 'She said, "ONE LOVE" I said, "Of course." Thank you' }];
    expect(buildSentences(cues).map((s) => s.text)).toEqual([
      'She said, "ONE LOVE"',
      'I said, "Of course."',
      "Thank you",
    ]);
  });

  test("마지막 문장이 마침표 없이 끝나도 버리지 않는다", () => {
    const cues = [{ start: 0, end: 2, text: "Thank you" }];
    expect(buildSentences(cues).map((s) => s.text)).toEqual(["Thank you"]);
  });
});

test("원본 자막이 겹치면 다음 자막의 첫 단어를 앞 문장에서 재생하지 않는다", () => {
  const result = buildSentences([
    { start: 418, end: 421, text: "First." },
    { start: 420, end: 423, text: "Second." },
  ]);
  expect(result[0].end).toBeCloseTo(420);
  expect(result[1].start).toBe(420);
});
