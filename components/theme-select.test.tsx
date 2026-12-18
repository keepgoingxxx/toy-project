import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { darkQuery, themeInit, themeKey } from "@/lib/theme";
import { ThemeSelect } from "./theme-select";

let media: EventTarget & { matches: boolean };
const dark = () => document.documentElement.classList.contains("dark");
const select = () => screen.getByRole("combobox", { name: "화면 테마" });
const choose = (value: string) => fireEvent.change(select(), { target: { value } });
const setDevice = (matches: boolean) => {
  media.matches = matches;
  media.dispatchEvent(new Event("change"));
};

beforeEach(() => {
  media = Object.assign(new EventTarget(), { matches: false });
  vi.stubGlobal("matchMedia", (query: string) => {
    expect(query).toBe(darkQuery);
    return media;
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
  document.documentElement.classList.remove("dark");
});

test.each([
  [null, true, true],
  ["light", true, false],
  ["dark", false, true],
  ["invalid", true, true],
  ["system", false, false],
] as const)("첫 화면과 마운트 이후 테마가 같다 (%s, %s)", (stored, device, expected) => {
  if (stored) localStorage.setItem(themeKey, stored);
  setDevice(device);
  new Function(themeInit)();
  expect(dark()).toBe(expected);
  render(<ThemeSelect />);
  expect(dark()).toBe(expected);
  expect(select()).toHaveValue(stored === "dark" || stored === "light" ? stored : "system");
});

test("기기 테마 변경, 수동 선택 유지, 재방문과 기기 설정 복귀", () => {
  const view = render(<ThemeSelect />);
  setDevice(true);
  expect(dark()).toBe(true);
  choose("light");
  setDevice(false);
  setDevice(true);
  expect(dark()).toBe(false);
  expect(localStorage.getItem(themeKey)).toBe("light");
  view.unmount();
  render(<ThemeSelect />);
  expect(select()).toHaveValue("light");
  choose("system");
  expect(dark()).toBe(true);
  setDevice(false);
  expect(dark()).toBe(false);
});

test("다른 탭에서 변경하거나 저장값을 지우면 즉시 반영한다", () => {
  const view = render(<ThemeSelect />);
  window.dispatchEvent(new StorageEvent("storage", { key: themeKey, newValue: "dark" }));
  expect(dark()).toBe(true);
  expect(select()).toHaveValue("dark");
  window.dispatchEvent(new StorageEvent("storage", { key: null }));
  expect(dark()).toBe(false);
  view.unmount();
  setDevice(true);
  expect(dark()).toBe(false);
});

test("저장소 접근이 거부되어도 수동 전환할 수 있다", () => {
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("blocked"); });
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("blocked"); });
  new Function(themeInit)();
  render(<ThemeSelect />);
  choose("dark");
  expect(dark()).toBe(true);
  choose("light");
  expect(dark()).toBe(false);
});
