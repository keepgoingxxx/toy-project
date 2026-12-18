import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";

import { readProgress, type SentenceResult } from "@/lib/practice/progress";

import { WatchView } from "./watch-view";

const mocks = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mocks.push, replace: vi.fn() }) }));
vi.mock("./youtube-player", () => ({
  YouTubePlayer: ({ onUnavailable }: { onUnavailable?: () => void }) => (
    <button type="button" onClick={onUnavailable}>
      재생 불가 흉내
    </button>
  ),
}));

beforeEach(() => {
  localStorage.clear();
  mocks.push.mockReset();
});

const prepared = {
  id: "eIho2S0ZahI",
  title: "How to Speak So That People Want to Listen",
  channel: "TED",
  durationSec: 599,
  sentenceCount: 10,
  aiMade: false,
  complete: true,
};
const aiVideo = { ...prepared, id: "abcdefghijk", title: "AI 영상", durationSec: 589, sentenceCount: 4, aiMade: true, complete: false };

const ok: SentenceResult = { correct: true, missed: [], hint: false, revealed: false };
const bad: SentenceResult = { correct: false, missed: [1], hint: true, revealed: false };

function store(id: string, sentenceCount: number | null, pos: number, results: SentenceResult[], at?: number) {
  localStorage.setItem(`dictation-progress:${id}`, JSON.stringify({ pos, results, sentenceCount, at }));
}

test("시작하지 않은 영상은 연습 순서 안내와 이어서 할 수 있다는 안내, 문장 연습 시작 버튼을 보여 준다", () => {
  render(<WatchView video={prepared} />);
  expect(screen.getByRole("heading", { name: prepared.title })).toBeInTheDocument();
  expect(screen.getByText("TED · 9:59 · 문장 10개")).toBeInTheDocument();
  expect(screen.getByText("자막 없이 끝까지 봅니다.")).toBeInTheDocument();
  expect(screen.getByText("문장 10개를 처음부터 하나씩 다시 듣고, 들은 그대로 입력합니다.")).toBeInTheDocument();
  expect(screen.getByText("중간에 나가도 이 기기에 저장돼서 이어서 할 수 있어요.")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "문장 연습 시작" })).toHaveAttribute("href", `/videos/${prepared.id}/practice`);
  expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  expect(screen.queryByText("AI가 받아 적은 스크립트라 실제 말과 다를 수 있어요")).not.toBeInTheDocument();
});

test("진행 중인 영상은 한 문장 수 / 전체 문장 수, 이어서 할 문장 번호, 진행 막대, 처음부터와 이어서 하기를 보여 준다", () => {
  store(prepared.id, 10, 3, [ok, bad, ok]);
  render(<WatchView video={prepared} />);
  expect(screen.getByText("3 / 10 문장")).toBeInTheDocument();
  expect(screen.getByText("4번째 문장부터 이어서")).toBeInTheDocument();
  expect(screen.getByRole("progressbar", { name: "받아쓰기 진행" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "처음부터" })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "이어서 하기" })).toHaveAttribute("href", `/videos/${prepared.id}/practice`);
  expect(screen.queryByRole("link", { name: "문장 연습 시작" })).not.toBeInTheDocument();
});

test("처음부터는 결과를 지우지 않고 1번 문장부터 연습하러 간다", () => {
  store(prepared.id, 10, 3, [ok, bad, ok]);
  render(<WatchView video={prepared} />);
  fireEvent.click(screen.getByRole("button", { name: "처음부터" }));
  expect(readProgress(prepared.id, 10)).toEqual({ pos: 0, results: [ok, bad, ok] });
  expect(mocks.push).toHaveBeenCalledWith(`/videos/${prepared.id}/practice`);
});

test("끝낸 영상은 끝까지 받아썼어요, 맞힌 문장 수, 결과 보기와 처음부터 다시를 보여 준다", () => {
  const results = Array.from({ length: 10 }, (_, i) => (i < 7 ? ok : bad));
  store(prepared.id, 10, 10, results);
  render(<WatchView video={prepared} />);
  expect(screen.getByText("끝까지 받아썼어요")).toBeInTheDocument();
  expect(screen.getByText("맞힌 문장 7 / 10")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "결과 보기" })).toHaveAttribute("href", `/videos/${prepared.id}/result`);
  fireEvent.click(screen.getByRole("button", { name: "처음부터 다시" }));
  expect(readProgress(prepared.id, 10).pos).toBe(0);
  expect(mocks.push).toHaveBeenCalledWith(`/videos/${prepared.id}/practice`);
});

test("영상을 재생할 수 없으면 이유를 알리는 빈 상태와 다른 영상 고르기 버튼만 보여 준다", () => {
  store(prepared.id, 10, 3, [ok, bad, ok]);
  render(<WatchView video={prepared} />);
  fireEvent.click(screen.getByRole("button", { name: "재생 불가 흉내" }));
  expect(screen.getByText("이 영상을 재생할 수 없어요")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "다른 영상 고르기" })).toHaveAttribute("href", "/");
  expect(screen.queryByRole("button", { name: "처음부터" })).not.toBeInTheDocument();
  expect(screen.queryByRole("link", { name: "이어서 하기" })).not.toBeInTheDocument();
  expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
});

test("AI가 만든 영상은 스크립트가 실제 말과 다를 수 있다는 안내를 보여 준다", () => {
  render(<WatchView video={aiVideo} />);
  expect(screen.getByText("AI가 받아 적은 스크립트라 실제 말과 다를 수 있어요")).toBeInTheDocument();
});

test("끝까지 만들어지기 전의 AI 영상은 시작 전 안내와 정보에 문장 수를 보여 주지 않는다", () => {
  render(<WatchView video={aiVideo} />);
  expect(screen.getByText("TED · 9:49")).toBeInTheDocument();
  expect(screen.getByText("문장을 처음부터 하나씩 다시 듣고, 들은 그대로 입력합니다.")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "문장 연습 시작" })).toBeInTheDocument();
});

test("끝까지 만들어지기 전의 진행 중인 AI 영상은 받아쓴 시각 / 영상 길이와 진행 막대를 보여 주고 완료로 보지 않는다", () => {
  store(aiVideo.id, null, 4, [ok, ok, bad, ok], 200);
  render(<WatchView video={aiVideo} />);
  expect(screen.getByText("3:20 / 9:49")).toBeInTheDocument();
  expect(screen.getByText("5번째 문장부터 이어서")).toBeInTheDocument();
  expect(screen.getByRole("progressbar", { name: "받아쓰기 진행" })).toHaveAttribute("aria-valuenow", String((200 / 589) * 100));
  expect(screen.queryByText(/4 \/ 4/)).not.toBeInTheDocument();
  expect(screen.queryByText("끝까지 받아썼어요")).not.toBeInTheDocument();
  expect(screen.getByRole("link", { name: "이어서 하기" })).toBeInTheDocument();
});

test("끝까지 만들어지고 마지막 문장까지 마친 AI 영상만 끝낸 영상으로 보여 준다", () => {
  const complete = { ...aiVideo, complete: true };
  store(complete.id, null, 4, [ok, ok, bad, ok], 580);
  render(<WatchView video={complete} />);
  expect(screen.getByText("TED · 9:49 · 문장 4개")).toBeInTheDocument();
  expect(screen.getByText("끝까지 받아썼어요")).toBeInTheDocument();
  expect(screen.getByText("맞힌 문장 3 / 4")).toBeInTheDocument();
});
