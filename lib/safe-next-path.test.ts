import { expect, test } from "vitest";
import { safeNextPath } from "./safe-next-path";

const origin = "https://app.example.com";

test("같은 사이트 안의 경로는 쿼리와 해시까지 그대로 돌려준다", () => {
  expect(safeNextPath("/settings", "/", origin)).toBe("/settings");
  expect(safeNextPath("/practice/abc?i=3#top", "/", origin)).toBe("/practice/abc?i=3#top");
});

test("슬래시 두 개로 시작하는 주소는 홈으로 바꾼다", () => {
  expect(safeNextPath("//evil.com", "/", origin)).toBe("/");
  expect(safeNextPath("//evil.com/path", "/", origin)).toBe("/");
});

test("역슬래시로 다른 호스트를 가리키는 주소는 홈으로 바꾼다", () => {
  expect(safeNextPath("/\\evil.com", "/", origin)).toBe("/");
  expect(safeNextPath("/\\/evil.com", "/", origin)).toBe("/");
});

test("절대 주소와 다른 스킴은 슬래시로 시작하지 않으므로 대체 경로를 돌려준다", () => {
  expect(safeNextPath("https://evil.com", "/", origin)).toBe("/");
  expect(safeNextPath(`${origin}/settings`, "/", origin)).toBe("/");
  expect(safeNextPath("javascript:alert(1)", "/", origin)).toBe("/");
  expect(safeNextPath("settings", "/", origin)).toBe("/");
});

test("문자열이 아닌 값은 지정한 대체 경로를 돌려준다", () => {
  expect(safeNextPath(undefined, "/home", origin)).toBe("/home");
  expect(safeNextPath(null, "/home", origin)).toBe("/home");
  expect(safeNextPath(["/settings"], "/home", origin)).toBe("/home");
});

test("상위 경로 표기는 같은 사이트 안에서 정리된다", () => {
  expect(safeNextPath("/a/../settings", "/", origin)).toBe("/settings");
});

test("출처를 주지 않으면 현재 창의 출처를 기준으로 판단한다", () => {
  expect(safeNextPath("/settings")).toBe("/settings");
  expect(safeNextPath("//evil.com")).toBe("/");
});
