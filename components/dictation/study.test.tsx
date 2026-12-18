import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { recordStudy, repeatCount, RepeatControl, StudyStats, WordReview } from "./study";

afterEach(() => { localStorage.clear(); vi.useRealTimers(); });

test("반복 기본값과 설정 유지", () => {
  render(<RepeatControl />);
  expect(repeatCount()).toBe(1);
  fireEvent.change(screen.getByRole("combobox"), {target: {value:"3"}});
  expect(repeatCount()).toBe(3);
});

test("계정별 정답률과 시간", () => {
  recordStudy("a", 61000, true);
  recordStudy("a", 0, false);
  recordStudy("b", 10000, true);
  render(<StudyStats user="a" />);
  expect(screen.getByText(/오늘 학습/)).toHaveTextContent("1분 1초 · 정답률 50% (1/2)");
});

test("오늘 다시 풀고 기억한 단어는 하루 뒤, 다음에는 3일 뒤에 복습한다", () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 30, 12));
  const rows = [{id:1,word:"day",meaning:"하루",sentence_text:"One day",sentence_ko:"어느 날",video_id:"v",sentence_index:1,created_at:""}];
  const open = () => render(<WordReview rows={rows} user="a" />);
  const click = (label:string) => fireEvent.click(screen.getByText(label));
  const flip = () => { click("오늘 복습 1개 시작"); click("뜻 보기"); };
  const view = open();
  flip();
  click("오늘 다시");
  flip();
  click("기억함 · 1일 뒤");
  expect(screen.getByText(/복습 완료/)).toHaveTextContent("2026-12-31");
  view.unmount();
  vi.setSystemTime(new Date(2026, 11, 31, 12));
  open();
  flip();
  click("기억함 · 3일 뒤");
  expect(screen.getByText(/복습 완료/)).toHaveTextContent("2027-01-03");
});
