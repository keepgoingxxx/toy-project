import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { recheck } from "./recheck";

const { claims, review } = vi.hoisted(() => ({ claims: vi.fn(), review: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getClaims: claims } }) }));
vi.mock("@/lib/practice/catalog", () => ({
  getVideo: async () => ({ video: { durationSec: 80 }, sentences: [{ start: 10, end: 12, text: "Test it." }] }),
}));
vi.mock("@/lib/transcription/gemini", () => ({
  reviewAudio: review,
  QuotaExhaustedError: class extends Error {},
}));
const id = "testvideo01";
const reply = { id: 0, matched: true, start: 9.6, end: 11.7, wordEdges: [9.6, 10.3, 10.5, 11.7] };
let user = 0;
beforeEach(() => {
  claims.mockResolvedValue({ data: { claims: { sub: String(++user) } } });
  review.mockReset().mockResolvedValue({ timings: [reply] });
  vi.spyOn(console, "info").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

test("로그인과 최신 자막을 확인하기 전에는 모델을 호출하지 않는다", async () => {
  claims.mockResolvedValueOnce({ data: null });
  expect(await recheck(id, 0, 10, 12, "first")).toHaveProperty("error");
  expect(await recheck(id, 0, 10, 13, "last")).toHaveProperty("error");
  expect(await recheck(id, 0, 10, 12, "bogus" as "first")).toHaveProperty("error");
  expect(review).not.toHaveBeenCalled();
});
test("선택한 문장 앞뒤 3초만 분석하고 같은 계정의 연속 호출을 막는다", async () => {
  expect(await recheck(id, 0, 10, 12, "first")).toEqual({ correction: { start: -4, end: -3 } });
  expect(review).toHaveBeenCalledWith(
    id,
    { from: 7, to: 15 },
    [{ id: 0, text: "Test it." }],
    expect.any(Number),
    expect.stringContaining("initial"),
  );
  expect(await recheck(id, 0, 10, 12, "last")).toHaveProperty("error");
  expect(review).toHaveBeenCalledOnce();
});
test("대본 불일치 시 정답을 수정하지 않고 인식 결과만 제공한다", async () => {
  review.mockResolvedValue({ timings: [{ ...reply, heard: "Testing." }] });
  expect(await recheck(id, 0, 10, 12, "text")).toEqual({ heard: "Testing.", correction: null });
});
test("불확실하거나 지나치게 이동한 결과는 적용할 수 없다", async () => {
  review.mockResolvedValue({ timings: [{ ...reply, start: 7.1, wordEdges: [7.1, 9, 10, 11.7] }] });
  expect(await recheck(id, 0, 10, 12, "next")).toEqual({ correction: null });
});

test("다음 문장 침범 신고는 끝에 여백을 더하지 않는다", async () => {
  expect(await recheck(id, 0, 10, 12, "next")).toEqual({ correction: { start: -4, end: -4 } });
});
