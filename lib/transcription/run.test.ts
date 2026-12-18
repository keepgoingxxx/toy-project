import { afterEach, beforeEach, expect, test, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  transcribeClip: vi.fn(),
  clipSentences: vi.fn(),
  verifyTiming: vi.fn(),
}));

vi.mock("@supabase/supabase-js", () => ({ createClient: mocks.createClient }));
vi.mock("./clips", () => ({
  clipRange: (idx: number, duration: number) => ({ idx, duration }),
  clipSentences: mocks.clipSentences,
}));
vi.mock("./gemini", async (importOriginal) => ({
  QuotaExhaustedError: (await importOriginal<typeof import("./gemini")>()).QuotaExhaustedError,
  transcribeClip: mocks.transcribeClip,
}));
vi.mock("./verify-timing", () => ({ verifyTiming: mocks.verifyTiming }));

import { QuotaExhaustedError } from "./gemini";
import { makeClips } from "./run";

type Call = [string, ...unknown[]];

function fakeSupabase(video: { data: unknown; error: unknown }, updateError: unknown = null) {
  const updates: { values: Record<string, unknown>; filters: Call[] }[] = [];
  function builder(result: unknown, filters: Call[]) {
    const b: Record<string, unknown> = {
      then: (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) => Promise.resolve(result).then(resolve, reject),
    };
    for (const name of ["select", "eq", "single", "lt"]) {
      b[name] = (...args: unknown[]) => {
        filters.push([name, ...args]);
        return b;
      };
    }
    return b;
  }
  const client = {
    from: vi.fn((table: string) => {
      if (table === "user_videos") return builder(video, []);
      return {
        update: (values: Record<string, unknown>) => {
          const filters: Call[] = [];
          updates.push({ values, filters });
          return builder({ error: updateError }, filters);
        },
      };
    }),
  };
  return { client, updates };
}

const deadline = Date.UTC(2026, 0, 1, 0, 10);

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "pk");
  vi.spyOn(console, "error").mockImplementation(() => {});
  mocks.transcribeClip.mockResolvedValue({ answer: true });
  mocks.clipSentences.mockReturnValue([{ text: "draft" }]);
  mocks.verifyTiming.mockImplementation(async (_v, idx) => [{ text: `verified ${idx}` }]);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

test("요청한 사용자의 토큰으로 세션을 저장하지 않는 클라이언트를 만든다", async () => {
  const { client } = fakeSupabase({ data: { duration_sec: 120 }, error: null });
  mocks.createClient.mockReturnValue(client);
  await makeClips("token-1", "vid", [], deadline);
  expect(mocks.createClient).toHaveBeenCalledWith("https://example.supabase.co", "pk", {
    global: { headers: { Authorization: "Bearer token-1" } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
});

test("구간을 순서대로 만들고 검증한 문장을 준비 상태로 저장한다", async () => {
  const { client, updates } = fakeSupabase({ data: { duration_sec: 120 }, error: null });
  mocks.createClient.mockReturnValue(client);
  await makeClips("t", "vid", [0, 1], deadline);

  expect(mocks.transcribeClip.mock.calls.map((c) => c[1])).toEqual([
    { idx: 0, duration: 120 },
    { idx: 1, duration: 120 },
  ]);
  expect(updates.map((u) => u.values)).toEqual([
    { status: "ready", failure: null, sentences: [{ text: "verified 0" }] },
    { status: "ready", failure: null, sentences: [{ text: "verified 1" }] },
  ]);
});

test("뒤에 남은 구간마다 60초씩, 최종 기록에 5초를 남기고 시각 검증 기한을 준다", async () => {
  const { client } = fakeSupabase({ data: { duration_sec: 200 }, error: null });
  mocks.createClient.mockReturnValue(client);
  await makeClips("t", "vid", [0, 1, 2], deadline);
  expect(mocks.verifyTiming.mock.calls.map((c) => c[4])).toEqual([
    deadline - 5000 - 120000,
    deadline - 5000 - 60000,
    deadline - 5000,
  ]);
});

test("다른 작업이 다시 잡은 구간을 덮어쓰지 않도록 만드는 중이고 기한 전에 갱신된 행만 고친다", async () => {
  const { client, updates } = fakeSupabase({ data: { duration_sec: 120 }, error: null });
  mocks.createClient.mockReturnValue(client);
  await makeClips("t", "vid", [3], deadline);
  expect(updates[0].filters).toEqual([
    ["eq", "video_id", "vid"],
    ["eq", "idx", 3],
    ["eq", "status", "making"],
    ["lt", "updated_at", new Date(deadline).toISOString()],
  ]);
});

test("할당량 소진은 quota 실패로 저장하고 다음 구간을 계속 만든다", async () => {
  const { client, updates } = fakeSupabase({ data: { duration_sec: 120 }, error: null });
  mocks.createClient.mockReturnValue(client);
  mocks.transcribeClip.mockRejectedValueOnce(new QuotaExhaustedError());
  await makeClips("t", "vid", [0, 1], deadline);
  expect(updates.map((u) => u.values)).toEqual([
    { status: "failed", failure: "quota" },
    { status: "ready", failure: null, sentences: [{ text: "verified 1" }] },
  ]);
  expect(console.error).not.toHaveBeenCalled();
});

test("그 밖의 오류는 error 실패로 저장하고 기록을 남긴다", async () => {
  const { client, updates } = fakeSupabase({ data: { duration_sec: 120 }, error: null });
  mocks.createClient.mockReturnValue(client);
  mocks.verifyTiming.mockRejectedValueOnce(new Error("boom"));
  await makeClips("t", "vid", [0], deadline);
  expect(updates.map((u) => u.values)).toEqual([{ status: "failed", failure: "error" }]);
  expect(console.error).toHaveBeenCalled();
});

test("준비 상태 저장이 실패하면 실패 상태로 다시 기록한다", async () => {
  const { client, updates } = fakeSupabase({ data: { duration_sec: 120 }, error: null }, new Error("write"));
  mocks.createClient.mockReturnValue(client);
  await expect(makeClips("t", "vid", [0], deadline)).resolves.toBeUndefined();
  expect(updates.map((u) => u.values.status)).toEqual(["ready", "failed"]);
});

test("영상 정보를 읽지 못하면 구간을 만들지 않는다", async () => {
  const { client, updates } = fakeSupabase({ data: null, error: new Error("missing") });
  mocks.createClient.mockReturnValue(client);
  await makeClips("t", "vid", [0, 1], deadline);
  expect(mocks.transcribeClip).not.toHaveBeenCalled();
  expect(updates).toEqual([]);
});
