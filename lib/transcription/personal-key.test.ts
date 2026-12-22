import { expect, test, vi } from "vitest";
import { loginTag, personalKey, validKey } from "./personal-key";

const login = { sub: "test", session_id: "session" };
const token = "AQ." + "aB_9-".repeat(60) + ".test==";
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => ({ value: loginTag(login) + token }) }),
}));

test("점이 포함된 긴 인증 키를 세션에서 그대로 읽는다", async () => {
  expect(validKey(token)).toBe(true);
  expect(await personalKey(login)).toBe(token);
  expect(await personalKey({ ...login, session_id: "other" })).toBeUndefined();
});

test("기존 키를 허용하고 공백, 제어 문자, 과도한 길이를 거부한다", () => {
  expect(validKey("AIza" + "Z".repeat(35))).toBe(true);
  for (const bad of ["", "short", token + " x", token + "\r\n", "a".repeat(2049)]) {
    expect(validKey(bad)).toBe(false);
  }
});
