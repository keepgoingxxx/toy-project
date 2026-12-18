import { afterEach, expect, test, vi } from "vitest";
import { darkQuery, preference, themeInit, themeKey } from "./theme";

afterEach(() => {
  localStorage.clear();
  document.documentElement.classList.remove("dark");
  vi.unstubAllGlobals();
});

test("저장값이 dark나 light일 때만 그대로 쓰고 나머지는 시스템 설정으로 본다", () => {
  expect(preference("dark")).toBe("dark");
  expect(preference("light")).toBe("light");
  expect(preference("system")).toBe("system");
  expect(preference(null)).toBe("system");
  expect(preference("DARK")).toBe("system");
  expect(preference("")).toBe("system");
});

function runInit(systemDark: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: query === darkQuery && systemDark }));
  new Function(themeInit)();
  return document.documentElement.classList.contains("dark");
}

test("초기 스크립트는 저장된 테마를 시스템 설정보다 우선한다", () => {
  localStorage.setItem(themeKey, "dark");
  expect(runInit(false)).toBe(true);
  localStorage.setItem(themeKey, "light");
  expect(runInit(true)).toBe(false);
});

test("초기 스크립트는 저장값이 없으면 시스템 설정을 따른다", () => {
  expect(runInit(true)).toBe(true);
  expect(runInit(false)).toBe(false);
});

test("저장소 접근이 막혀도 초기 스크립트는 시스템 설정으로 동작한다", () => {
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
    throw new Error("blocked");
  });
  try {
    expect(runInit(true)).toBe(true);
  } finally {
    vi.restoreAllMocks();
  }
});
