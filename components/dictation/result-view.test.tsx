import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";

import { readProgress, type SentenceResult } from "@/lib/practice/progress";

import { ResultView } from "./result-view";

const mocks = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mocks.push, replace: mocks.replace }) }));

beforeEach(() => {
  localStorage.clear();
  mocks.push.mockReset();
  mocks.replace.mockReset();
});

const video = { id: "eIho2S0ZahI", title: "How to Speak So That People Want to Listen", channel: "TED", durationSec: 599 };
const sentences = ["I like apples.", "She sells sea shells.", "We went home.", "It was late."];

const ok: SentenceResult = { correct: true, missed: [], hint: false, revealed: false };
const okHint: SentenceResult = { correct: true, missed: [], hint: true, revealed: false };
const wrong: SentenceResult = { correct: false, missed: [1, 2], hint: false, revealed: false };
const revealed: SentenceResult = { correct: false, missed: [], hint: false, revealed: true };

function store(pos: number, results: SentenceResult[], sentenceCount: number | null = sentences.length) {
  localStorage.setItem(`dictation-progress:${video.id}`, JSON.stringify({ pos, results, sentenceCount }));
}

const rows = () => screen.getAllByRole("listitem");

test("영상 제목, 힌트 포함 맞힌 문장 수 / 전체, 힌트 쓴 문장 수, 정답 본 문장 수를 보여 준다", () => {
  store(4, [ok, okHint, wrong, revealed]);
  render(<ResultView video={video} sentences={sentences} />);
  expect(screen.getByText(video.title)).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "끝까지 받아썼어요" })).toBeInTheDocument();
  expect(screen.getByText("2", { selector: "b" })).toBeInTheDocument();
  expect(screen.getByText("/ 4")).toBeInTheDocument();
  expect(screen.getByText("힌트 사용 1 · 정답 봄 1")).toBeInTheDocument();
});

test("처음에는 다시 볼 문장 탭이 열리고, 탭마다 문장 수가 표시된다", () => {
  store(4, [ok, okHint, wrong, revealed]);
  render(<ResultView video={video} sentences={sentences} />);
  const review = screen.getByRole("tab", { name: /다시 볼 문장/ });
  const all = screen.getByRole("tab", { name: /전체/ });
  expect(review).toHaveAttribute("aria-selected", "true");
  expect(review).toHaveTextContent("다시 볼 문장2");
  expect(all).toHaveTextContent("전체4");
  expect(rows()).toHaveLength(2);
  expect(rows()[0]).toHaveTextContent("We went home.");
  expect(rows()[1]).toHaveTextContent("It was late.");

  fireEvent.click(all);
  expect(all).toHaveAttribute("aria-selected", "true");
  expect(rows()).toHaveLength(4);
});

test("목록의 문장에는 맞음·틀림 표시, 놓친 단어 강조, 힌트 또는 정답 봄 배지가 붙는다", () => {
  store(4, [ok, okHint, wrong, revealed]);
  render(<ResultView video={video} sentences={sentences} />);
  fireEvent.click(screen.getByRole("tab", { name: /전체/ }));
  const [first, second, third, fourth] = rows();

  expect(within(first).getByLabelText("맞음")).toBeInTheDocument();
  expect(within(first).queryByText(/힌트|정답 봄/)).not.toBeInTheDocument();

  expect(within(second).getByLabelText("맞음")).toBeInTheDocument();
  expect(within(second).getByText("힌트")).toBeInTheDocument();

  expect(within(third).getByLabelText("틀림")).toBeInTheDocument();
  const marks = third.querySelectorAll("mark");
  expect([...marks].map((m) => m.textContent)).toEqual(["went", "home"]);
  // Punctuation stays outside the highlight.
  expect(third).toHaveTextContent("We went home.");

  expect(within(fourth).getByLabelText("틀림")).toBeInTheDocument();
  expect(within(fourth).getByText("정답 봄")).toBeInTheDocument();
});

test("다시 볼 문장이 없으면 빈 상태가 나온다", () => {
  store(4, [ok, okHint, ok, ok]);
  render(<ResultView video={video} sentences={sentences} />);
  expect(screen.getByRole("tab", { name: /다시 볼 문장/ })).toHaveTextContent("다시 볼 문장0");
  expect(screen.getByText("다시 볼 문장이 없어요")).toBeInTheDocument();
  expect(screen.queryAllByRole("listitem")).toHaveLength(0);
});

test("처음부터 다시는 결과를 지우지 않고 1번 문장부터 연습하러 가며, 결과 화면에서 내쫓지 않는다", () => {
  store(4, [ok, okHint, wrong, revealed]);
  render(<ResultView video={video} sentences={sentences} />);
  fireEvent.click(screen.getByRole("button", { name: "처음부터 다시" }));
  expect(readProgress(video.id, 4)).toEqual({ pos: 0, results: [ok, okHint, wrong, revealed] });
  expect(mocks.push).toHaveBeenCalledWith(`/videos/${video.id}/practice`);
  expect(mocks.replace).not.toHaveBeenCalled();
});

test("다른 영상 고르기는 영상 목록으로 간다", () => {
  store(4, [ok, okHint, wrong, revealed]);
  render(<ResultView video={video} sentences={sentences} />);
  expect(screen.getByRole("link", { name: "다른 영상 고르기" })).toHaveAttribute("href", "/");
});

test("끝내지 않은 영상의 결과 화면은 보여 주지 않고 영상 보기 화면으로 돌려보낸다", () => {
  store(2, [ok, wrong]);
  const { container } = render(<ResultView video={video} sentences={sentences} />);
  expect(container).toBeEmptyDOMElement();
  expect(mocks.replace).toHaveBeenCalledWith(`/videos/${video.id}`);
});

test("AI가 만든 영상도 이 기기에 저장된 진행으로 결과를 보여 준다", () => {
  store(4, [ok, okHint, wrong, revealed], null);
  render(<ResultView video={video} sentences={sentences} aiMade />);
  expect(screen.getByText("힌트 사용 1 · 정답 봄 1")).toBeInTheDocument();
  expect(mocks.replace).not.toHaveBeenCalled();
});
