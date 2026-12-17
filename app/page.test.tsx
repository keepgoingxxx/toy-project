import { render, screen, within } from "@testing-library/react";
import { beforeEach, expect, test } from "vitest";

import Home from "@/app/page";
import { saveResult } from "@/lib/practice/progress";
import { VIDEOS } from "@/lib/practice/videos";

const video = VIDEOS[0];
const n = video.sentences.length;
const right = { correct: true, missed: [], hint: false, revealed: false };

beforeEach(() => localStorage.clear());

const item = () => screen.getByRole("link", { name: new RegExp(video.title) });

test("첫 화면에 연습 영상이 목록으로 나오고 항목마다 길이, 제목, 채널, 문장 수가 보인다", () => {
  render(<Home />);
  expect(screen.getByRole("heading", { level: 1, name: "오늘 들을 영상" })).toBeInTheDocument();
  expect(item()).toHaveAttribute("href", `/videos/${video.id}`);
  expect(within(item()).getByText("9:49")).toBeInTheDocument();
  expect(within(item()).getByText(`TED · 문장 ${n}개`)).toBeInTheDocument();
  expect(item().querySelector("img")).toHaveAttribute("src", expect.stringContaining(video.id));
});

test("시작하지 않은 영상에는 진행 표시가 없다", () => {
  render(<Home />);
  expect(within(item()).queryByRole("progressbar")).not.toBeInTheDocument();
  expect(within(item()).queryByText(/완료/)).not.toBeInTheDocument();
});

test("진행 중인 영상에는 진행 막대와 한 문장 수 / 전체 문장 수가 보인다", () => {
  saveResult(video.id, n, 0, right);
  saveResult(video.id, n, 1, right);
  render(<Home />);
  expect(within(item()).getByRole("progressbar")).toBeInTheDocument();
  expect(within(item()).getByText(`2 / ${n}`)).toBeInTheDocument();
});

test("끝낸 영상에는 완료 · 맞힌 문장 n / N이 보인다", () => {
  for (let i = 0; i < n; i++) saveResult(video.id, n, i, { ...right, correct: i !== 0 });
  render(<Home />);
  expect(within(item()).getByText(`완료 · 맞힌 문장 ${n - 1} / ${n}`)).toBeInTheDocument();
  expect(within(item()).queryByRole("progressbar")).not.toBeInTheDocument();
});
