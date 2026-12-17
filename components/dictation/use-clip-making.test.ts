import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { useClipMaking } from "./use-clip-making";

const mocks = vi.hoisted(() => ({
  router: { refresh: vi.fn() }, requestClip: vi.fn(), select: vi.fn(), read: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => mocks.router }));
vi.mock("@/app/videos/actions", () => ({ requestClip: mocks.requestClip }));
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    from: () => ({
      select: mocks.select.mockReturnThis(), eq: vi.fn().mockReturnThis(),
      abortSignal: vi.fn().mockReturnThis(), maybeSingle: mocks.read,
    }),
  }),
}));

const pending = { idx: 1, status: "none", failure: null } as const;
const making = { ...pending, status: "making" } as const;
const advance = async (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

test("생성 중에는 상태만 조회하고 완료될 때 한 번만 페이지를 갱신한다", async () => {
  mocks.read.mockResolvedValue({ data: { status: "making", updated_at: new Date().toISOString() } });
  renderHook(() => useClipMaking("id", making, true, true));
  await advance(60_000);
  expect(mocks.read).toHaveBeenCalledTimes(20);
  expect(mocks.select).toHaveBeenCalledWith("status, updated_at");
  expect(mocks.router.refresh).not.toHaveBeenCalled();
  mocks.read.mockResolvedValue({ data: { status: "ready" } });
  await advance(9_000);
  expect(mocks.router.refresh).toHaveBeenCalledOnce();
});

test("백그라운드에서는 조회하지 않고 돌아오면 조회한다", async () => {
  const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
  mocks.read.mockResolvedValue({ data: { status: "failed" } });
  renderHook(() => useClipMaking("id", making, false, true));
  await advance(9_000);
  expect(mocks.read).not.toHaveBeenCalled();
  visibility.mockReturnValue("visible");
  await advance(3_000);
  expect(mocks.router.refresh).toHaveBeenCalledOnce();
});

test("요청 실패 후 수동 재시도는 한 번만 실행하고 성공 시 갱신한다", async () => {
  mocks.requestClip.mockRejectedValueOnce(new Error("offline")).mockResolvedValue({});
  const { result } = renderHook(() => useClipMaking("id", pending, true, true));
  await advance(1);
  expect(result.current.failed).toBe(true);
  await act(async () => { await Promise.all([result.current.retry(), result.current.retry()]); });
  expect(mocks.requestClip).toHaveBeenCalledTimes(2);
  expect(result.current.failed).toBe(false);
  expect(mocks.router.refresh).toHaveBeenCalledOnce();
});

test("로그인이 만료되면 자동 재요청 없이 로그인 안내로 전환한다", async () => {
  mocks.requestClip.mockResolvedValue({ error: "login" });
  const { result } = renderHook(() => useClipMaking("id", pending, true, true));
  await advance(100);
  expect(result.current.login).toBe(true);
  expect(mocks.requestClip).toHaveBeenCalledOnce();
});

test("상태 조회가 연속 실패해도 무한 대기하지 않는다", async () => {
  mocks.read.mockRejectedValue(new Error("offline"));
  const { result } = renderHook(() => useClipMaking("id", making, true, true));
  await advance(12_000);
  expect(mocks.read).toHaveBeenCalledTimes(3);
  expect(result.current.failed).toBe(true);
});

test("서버 요청이 응답하지 않아도 재시도 상태로 돌아온다", async () => {
  mocks.requestClip.mockReturnValue(new Promise(() => {}));
  const { result } = renderHook(() => useClipMaking("id", pending, true, true));
  await advance(21_000);
  expect(result.current.retrying).toBe(false);
  expect(result.current.failed).toBe(true);
});

test("다음 구간이 아직 필요 없으면 조회를 멈추고 가까워지면 다시 시작한다", async () => {
  mocks.read.mockResolvedValue({ data: { status: "making", updated_at: new Date().toISOString() } });
  const { rerender } = renderHook((wanted) => useClipMaking("id", making, true, wanted), { initialProps: false });
  await advance(60000);
  expect(mocks.read).not.toHaveBeenCalled();
  rerender(true);
  await advance(3000);
  expect(mocks.read).toHaveBeenCalledOnce();
  rerender(false);
  await advance(60000);
  expect(mocks.read).toHaveBeenCalledOnce();
});
