import { expect, test, vi } from "vitest";

import { saveAccountResult } from "./account-results";

const { claims, upsert } = vi.hoisted(() => ({ claims: vi.fn(), upsert: vi.fn() }));
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({ auth: { getClaims: claims }, from: () => ({ upsert }) }),
}));

const save = () => saveAccountResult("testvideo01", 0, "Hello", { correct: false, missed: [0], hint: false, revealed: false });

test("비로그인 연습은 계정 저장 실패로 처리하지 않는다", async () => {
  claims.mockResolvedValueOnce({ data: null, error: { name: "AuthSessionMissingError" } });
  expect(await save()).toBe("guest");
  expect(upsert).not.toHaveBeenCalled();
});

test("DB 저장 및 연결 오류는 연습을 중단하지 않고 실패를 전달한다", async () => {
  const log = vi.spyOn(console, "warn").mockImplementation(() => {});
  try {
    claims.mockResolvedValue({ data: { claims: { sub: "user" } } });
    upsert.mockResolvedValueOnce({ error: null }).mockResolvedValueOnce({ error: new Error("DB") });
    expect(await save()).toBe("saved");
    expect(await save()).toBe("failed");
    claims.mockRejectedValueOnce(new Error("offline"));
    expect(await save()).toBe("failed");
  } finally {
    log.mockRestore();
  }
});
