import { act, fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { PracticeView } from "./practice-view";
import { VIDEOS } from "@/lib/practice/videos";
import { recheck } from "@/app/videos/recheck";
vi.mock("@/app/videos/recheck", () => ({ recheck: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
const click = (name: string) => fireEvent.click(screen.getByText(name));
test("후보 재생은 저장하지 않고 적용 버튼으로만 저장한다", async () => {
  localStorage.clear();
  vi.mocked(recheck).mockResolvedValue({ correction: { start: -3, end: 1 } });
  render(<PracticeView user="a" video={VIDEOS[0]} />);
  click("싱크가 안 맞아요");
  fireEvent.change(screen.getByLabelText(/어떤 문제가/), { target: { value: "last" } });
  click("신고하고 재분석");
  await screen.findByText("재분석 듣기");
  expect(recheck).toHaveBeenCalledWith(VIDEOS[0].id, 0, expect.any(Number), expect.any(Number), "last");
  click("재분석 듣기");
  expect(localStorage.length).toBe(0);
  click("재분석 적용");
  expect(screen.getByText("시작 0.0초")).toBeInTheDocument();
  expect(screen.getByText("끝 +0.1초")).toBeInTheDocument();
  expect(localStorage.length).toBe(1);
});
test("문장을 바꾼 뒤 이전 분석이 도착해도 다음 문장에는 표시하지 않는다", async () => {
  localStorage.clear();
  let finish!: () => void;
  vi.mocked(recheck).mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = () => resolve({ correction: { start: -1, end: 0 } });
      }),
  );
  render(<PracticeView user="a" video={VIDEOS[1]} />);
  click("싱크가 안 맞아요");
  click("신고하고 재분석");
  fireEvent.keyDown(window, { altKey: true, code: "KeyN" });
  await act(async () => finish());
  expect(screen.queryByText("재분석 적용")).toBeNull();
  expect(localStorage.length).toBe(0);
});

test("첫 단어 잘림 신고에 더 늦게 시작하는 결과는 제안하지 않는다", async () => {
  localStorage.clear();
  vi.mocked(recheck).mockResolvedValue({ correction: { start: 2, end: 0 } });
  render(<PracticeView user="a" video={VIDEOS[0]} />);
  click("싱크가 안 맞아요");
  click("신고하고 재분석");
  await screen.findByText(/신고한 방향/);
  expect(screen.queryByText("재분석 적용")).toBeNull();
});
