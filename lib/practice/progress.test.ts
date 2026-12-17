import { beforeEach, describe, expect, test, vi } from "vitest";

import { correctCount, progressStatus, readProgress, restartProgress, saveResult } from "./progress";

const right = { correct: true, missed: [], hint: false, revealed: false };
const wrong = { correct: false, missed: [1], hint: true, revealed: false };
const revealed = { correct: false, missed: [], hint: false, revealed: true };

beforeEach(() => localStorage.clear());

describe("진행", () => {
  test("시작하지 않은 영상은 1번 문장부터이고 진행 표시가 없다", () => {
    const progress = readProgress("v1", 3);
    expect(progress).toEqual({ pos: 0, results: [] });
    expect(progressStatus(progress, 3)).toBe("new");
  });

  test("문장을 확인하면 그 결과와 다음 문장 위치가 이 기기에 남는다", () => {
    saveResult("v1", 3, 0, right);
    saveResult("v1", 3, 1, wrong);
    const progress = readProgress("v1", 3);
    expect(progress).toEqual({ pos: 2, results: [right, wrong] });
    expect(progressStatus(progress, 3)).toBe("doing");
  });

  test("앞 문장으로 돌아가 다시 확인해도 이어서 할 위치는 뒤로 가지 않는다", () => {
    saveResult("v1", 3, 0, wrong);
    saveResult("v1", 3, 1, wrong);
    saveResult("v1", 3, 0, right);
    expect(readProgress("v1", 3)).toEqual({ pos: 2, results: [right, wrong] });
  });

  test("마지막 문장까지 마치면 끝낸 영상이 되고, 정답 본 문장은 맞힌 문장에 들지 않는다", () => {
    saveResult("v1", 3, 0, right);
    saveResult("v1", 3, 1, { ...right, hint: true });
    saveResult("v1", 3, 2, revealed);
    const progress = readProgress("v1", 3);
    expect(progressStatus(progress, 3)).toBe("done");
    expect(correctCount(progress)).toBe(2);
  });

  test("처음부터는 1번 문장부터 시작하되 이전 결과를 지우지 않고, 다시 확인한 문장만 바뀐다", () => {
    saveResult("v1", 2, 0, right);
    saveResult("v1", 2, 1, right);
    expect(restartProgress("v1", 2)).toEqual({ pos: 0, results: [right, right] });
    saveResult("v1", 2, 0, wrong);
    expect(readProgress("v1", 2)).toEqual({ pos: 1, results: [wrong, right] });
  });

  test("영상마다 진행이 따로 남는다", () => {
    saveResult("v1", 3, 0, right);
    expect(readProgress("v2", 3)).toEqual({ pos: 0, results: [] });
  });

  test("준비한 자막이 바뀌어 문장 수가 달라지면 저장된 진행을 버린다", () => {
    saveResult("v1", 3, 0, right);
    expect(readProgress("v1", 4)).toEqual({ pos: 0, results: [] });
  });

  test("저장된 값이 깨져 있으면 처음부터 시작한다", () => {
    localStorage.setItem("dictation-progress:v1", "{not json");
    expect(readProgress("v1", 3)).toEqual({ pos: 0, results: [] });
  });
});

describe("AI가 만든 영상의 진행", () => {
  test("문장 수가 늘어도 진행과 결과가 남고, 이어서 할 시각을 함께 저장한다", () => {
    saveResult("ai", null, 0, right, 4.5);
    saveResult("ai", null, 1, wrong, 9);
    expect(readProgress("ai", null)).toEqual({ pos: 2, results: [right, wrong], at: 9 });
    expect(progressStatus(readProgress("ai", null), Infinity)).toBe("doing");
  });

  test("앞 문장을 다시 확인해도 이어서 할 시각은 그대로다", () => {
    saveResult("ai", null, 0, right, 4.5);
    saveResult("ai", null, 1, wrong, 9);
    saveResult("ai", null, 0, wrong, 4.5);
    expect(readProgress("ai", null).at).toBe(9);
  });

  test("처음부터 다시 하면 1번 문장부터다", () => {
    saveResult("ai", null, 0, right, 4.5);
    expect(restartProgress("ai", null)).toEqual({ pos: 0, results: [right] });
  });
});

test("기기 저장소가 차단돼도 현재 탭에서 이어서 풀 수 있다", () => {
  const fail = () => { throw new DOMException("blocked", "SecurityError"); };
  const get = vi.spyOn(Storage.prototype, "getItem").mockImplementation(fail);
  const set = vi.spyOn(Storage.prototype, "setItem").mockImplementation(fail);
  try {
    expect(readProgress("blocked", 3).pos).toBe(0);
    saveResult("blocked", 3, 0, right);
    expect(readProgress("blocked", 3)).toEqual({ pos: 1, results: [right] });
  } finally {
    get.mockRestore();
    set.mockRestore();
  }
  saveResult("blocked", 3, 1, wrong);
  expect(readProgress("blocked", 3).results).toEqual([right, wrong]);
});

test("저장된 위치가 숫자가 아니면 처음부터 연습한다", () => {
  localStorage.setItem("dictation-progress:v1", JSON.stringify({ sentenceCount: 3, results: [], pos: "oops" }));
  expect(readProgress("v1", 3)).toEqual({ pos: 0, results: [] });
});

test("잘못 저장된 오답 목록은 제외하고 나머지 기록을 유지한다", () => {
  localStorage.setItem("dictation-progress:v1", JSON.stringify({
    sentenceCount: 2, pos: 2, results: [right, { ...wrong, missed: {} }, right],
  }));
  expect(readProgress("v1", 2)).toEqual({ pos: 2, results: [right, null] });
});
