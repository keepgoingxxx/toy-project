import { afterEach, expect, test, vi } from "vitest";
import { personalKey, keyCookie } from "@/lib/transcription/personal-key";
import { clearKey, saveKey } from "./gemini";

const login = { sub: "user", session_id: "session" };
const set = vi.fn();
vi.mock("next/headers", () => ({
  cookies: async () => ({ set, get: () => ({ value: set.mock.lastCall?.[1] }) }),
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getClaims: async () => ({ data: { claims: login } }) } }),
}));
afterEach(() => {
  set.mockClear();
  vi.unstubAllGlobals();
});

test("검증한 키는 같은 로그인에서만 사용하며 삭제할 수 있다", async () => {
  const key = "mock-personal-test-key-123";
  const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200 });
  vi.stubGlobal("fetch", fetchMock);
  expect(await saveKey("bad")).toBeTruthy();
  expect(fetchMock).not.toHaveBeenCalled();
  expect(await saveKey(" " + key)).toBeNull();
  expect(set).toHaveBeenCalledWith(keyCookie, expect.any(String), expect.objectContaining({ httpOnly: true }));
  expect(await personalKey(login)).toBe(key);
  expect(await personalKey({ ...login, sub: "other" })).toBeUndefined();
  expect(await personalKey({ ...login, session_id: "next" })).toBeUndefined();
  fetchMock.mockResolvedValue({ status: 403, ok: false });
  expect(await saveKey(key + "bad")).toContain("권한");
  expect(await personalKey(login)).toBe(key);
  await clearKey();
  expect(await personalKey(login)).toBeUndefined();
});
