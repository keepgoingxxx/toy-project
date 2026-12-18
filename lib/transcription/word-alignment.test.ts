import { expect, test } from "vitest";
import { alignedEdges } from "./word-alignment";

test("단어마다 시작과 끝이 있는 올바른 시각을 밀리초 단위로 반올림해 돌려준다", () => {
  expect(alignedEdges("hello big world", [10.0004, 10.4, 10.5, 10.9, 11, 11.6006], 10, 11.6)).toEqual([
    10, 10.4, 10.5, 10.9, 11, 11.601,
  ]);
});

test("단어 수와 시각 개수가 맞지 않거나 배열이 아니면 거부한다", () => {
  expect(alignedEdges("hello world", [0, 0.5], 0, 0.5)).toBeNull();
  expect(alignedEdges("hello", "0,0.5", 0, 0.5)).toBeNull();
  expect(alignedEdges("hello", null, 0, 0.5)).toBeNull();
});

test("문장 구간이 잘못됐으면 거부한다", () => {
  expect(alignedEdges("hello", [0, 0.5], 0.5, 0.5)).toBeNull();
  expect(alignedEdges("hello", [0, 0.5], NaN, 0.5)).toBeNull();
  expect(alignedEdges("hello", [0, 0.5], 0, Infinity)).toBeNull();
});

test("100단어가 넘는 문장은 거부한다", () => {
  const text = Array.from({ length: 101 }, () => "a").join(" ");
  const value = Array.from({ length: 101 }, (_, i) => [i * 0.1, i * 0.1 + 0.05]).flat();
  expect(alignedEdges(text, value, 0, value[value.length - 1])).toBeNull();
});

test("음수, 숫자가 아닌 값, 너무 짧거나 긴 단어는 거부한다", () => {
  expect(alignedEdges("hi", [-0.1, 0.3], 0, 0.3)).toBeNull();
  expect(alignedEdges("hi", ["0", 0.3], 0, 0.3)).toBeNull();
  expect(alignedEdges("hi", [0, 0.02], 0, 0.02)).toBeNull();
  expect(alignedEdges("hi", [0, 3.1], 0, 3.1)).toBeNull();
});

test("앞 단어보다 먼저 시작하거나 3초 넘게 떨어진 단어는 거부한다", () => {
  expect(alignedEdges("a b", [0, 0.5, 0.4, 0.8], 0, 0.8)).toBeNull();
  expect(alignedEdges("a b", [0, 0.5, 3.6, 4], 0, 4)).toBeNull();
  expect(alignedEdges("a b", [0, 0.5, 0.5, 0.8], 0, 0.8)).toEqual([0, 0.5, 0.5, 0.8]);
});

test("첫 단어 시작이나 마지막 단어 끝이 문장 구간에서 0.25초 넘게 벗어나면 거부한다", () => {
  expect(alignedEdges("a b", [1, 1.5, 1.6, 2], 1.25, 2)).toEqual([1, 1.5, 1.6, 2]);
  expect(alignedEdges("a b", [1, 1.5, 1.6, 2], 1.3, 2)).toBeNull();
  expect(alignedEdges("a b", [1, 1.5, 1.6, 2], 1, 2.3)).toBeNull();
});

test("앞뒤 공백과 연속 공백은 단어 수에 영향을 주지 않는다", () => {
  expect(alignedEdges("  a   b ", [0, 0.5, 0.6, 1], 0, 1)).toEqual([0, 0.5, 0.6, 1]);
});
