import { expect, test } from "vitest";
import { parseSrt } from "./srt";

test("번호와 시각, 여러 줄 대사를 가진 블록을 초 단위 구간 하나로 읽는다", () => {
  const srt = "1\n00:00:01,500 --> 00:00:03,250\nHello there,\nmy friend.\n\n2\n00:01:02,000 --> 01:00:00,001\nBye\n";
  expect(parseSrt(srt)).toEqual([
    { start: 1.5, end: 3.25, text: "Hello there, my friend." },
    { start: 62, end: 3600.001, text: "Bye" },
  ]);
});

test("윈도 줄바꿈, 시 생략, 점 구분 밀리초와 짧은 밀리초를 받아들인다", () => {
  const srt = "1\r\n01:02.5 --> 01:03.25\r\nShort\r\n\r\n2\r\n00:00:04.1234 --> 00:00:05,000\r\nLong ms\r\n";
  expect(parseSrt(srt)).toEqual([
    { start: 62.5, end: 63.25, text: "Short" },
    { start: 4.123, end: 5, text: "Long ms" },
  ]);
});

test("대사가 비었거나 시각 줄이 없는 블록은 건너뛴다", () => {
  const srt = "WEBVTT note\n\n1\n00:00:01,000 --> 00:00:02,000\n\n2\n00:00:03,000 --> 00:00:04,000\n  spaced   out  \n";
  expect(parseSrt(srt)).toEqual([{ start: 3, end: 4, text: "spaced out" }]);
});

test("빈 문자열은 빈 목록을 돌려준다", () => {
  expect(parseSrt("")).toEqual([]);
});

test("형식이 틀린 시각은 오류를 낸다", () => {
  expect(() => parseSrt("1\nabc --> 00:00:02,000\nHi")).toThrow("Bad SRT timestamp");
});
