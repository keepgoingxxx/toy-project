import { withKey } from "./job-key";
import { afterEach, expect, test, vi } from "vitest";

import { clipRange } from "./clips";
import { transcribeClip } from "./gemini";
import { JOB_BUDGET_MS, STALL_MS } from "./timing";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

test("분당 제한이 계속돼도 DB가 작업을 다시 허용하기 전에 재시도를 중단한다", async () => {
  vi.useFakeTimers();
  vi.stubEnv("GEMINI_API_KEY", "mock");
  vi.stubEnv("GEMINI_MODELS", "mock");
  const fetchMock = vi.fn(async () => new Response("PerMinute", { status: 429 }));
  vi.stubGlobal("fetch", fetchMock);
  const task = expect(transcribeClip("testvideo01", clipRange(0, 120))).rejects.toThrow("시간 초과");
  await vi.advanceTimersByTimeAsync(JOB_BUDGET_MS);
  await task;
  expect(fetchMock).toHaveBeenCalledTimes(3);
  expect(JOB_BUDGET_MS).toBeLessThan(STALL_MS);
});

test("앞 구간에서 작업 시간이 소진되면 같은 요청의 다음 구간은 API를 다시 호출하지 않는다", async () => {
  vi.stubEnv("GEMINI_API_KEY", "mock");
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  await expect(transcribeClip("testvideo01", clipRange(1, 120), Date.now() - 1)).rejects.toThrow("시간 초과");
  expect(fetchMock).not.toHaveBeenCalled();
});

test("개인 키의 일일 한도는 다른 계정과 기본 키에 영향을 주지 않는다", async () => {
  vi.stubEnv("GEMINI_API_KEY", "default");
  vi.stubEnv("GEMINI_MODELS", "one");
  const keys: string[] = [];
  vi.stubGlobal("fetch", async (_url: string, options: RequestInit) => {
    const key = new Headers(options.headers).get("x-goog-api-key")!;
    keys.push(key);
    if (key === "limited") return new Response("PerDay", { status: 429 });
    return Response.json({ candidates: [{ content: { parts: [{ text: '{"sentences":[]}' }] } }] });
  });
  const run = () => transcribeClip("testvideo01", clipRange(0, 120));
  await expect(withKey("limited", run)).rejects.toThrow("quota");
  await Promise.all([withKey("second", run), run()]);
  expect(keys).toEqual(["limited", "second", "default"]);
});
