import { afterEach, expect, test } from "vitest";
import { ignoreShortcut } from "./keyboard";

afterEach(() => {
  document.body.innerHTML = "";
});

function press(target: EventTarget, init: KeyboardEventInit = {}) {
  let result: boolean | undefined;
  const listener = (e: Event) => {
    result = ignoreShortcut(e as KeyboardEvent);
  };
  document.addEventListener("keydown", listener);
  target.dispatchEvent(new KeyboardEvent("keydown", { key: "k", bubbles: true, cancelable: true, ...init }));
  document.removeEventListener("keydown", listener);
  return result;
}

test("본문에서 누른 일반 키는 페이지 단축키로 처리한다", () => {
  expect(press(document.body)).toBe(false);
  const button = document.body.appendChild(document.createElement("button"));
  expect(press(button)).toBe(false);
});

test("입력창, 텍스트 영역, 선택 상자에서 누른 키는 무시한다", () => {
  for (const tag of ["input", "textarea", "select"]) {
    const el = document.body.appendChild(document.createElement(tag));
    expect(press(el)).toBe(true);
  }
});

test("편집 가능한 요소에서 누른 키는 무시한다", () => {
  const div = document.body.appendChild(document.createElement("div"));
  div.contentEditable = "true";
  // jsdom은 isContentEditable을 구현하지 않으므로 브라우저 값을 흉내 낸다.
  Object.defineProperty(div, "isContentEditable", { value: true });
  expect(press(div)).toBe(true);
});

test("조합 키, 반복 입력, 한글 조합 중 입력은 무시한다", () => {
  for (const init of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }, { repeat: true }, { isComposing: true }]) {
    expect(press(document.body, init)).toBe(true);
  }
});

test("Shift만 함께 누른 키는 단축키로 처리한다", () => {
  expect(press(document.body, { shiftKey: true })).toBe(false);
});

test("이미 다른 처리기가 기본 동작을 막은 키는 무시한다", () => {
  const el = document.body.appendChild(document.createElement("button"));
  el.addEventListener("keydown", (e) => e.preventDefault());
  expect(press(el)).toBe(true);
});
