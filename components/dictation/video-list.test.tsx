import { render, screen, within } from "@testing-library/react";
import { beforeEach, expect, test } from "vitest";

import type { VideoSummary } from "@/lib/practice/catalog";
import type { SentenceResult } from "@/lib/practice/progress";

import { VideoList } from "./video-list";

beforeEach(() => localStorage.clear());

const prepared: VideoSummary = {
  id: "eIho2S0ZahI",
  title: "How to Speak So That People Want to Listen",
  channel: "TED",
  durationSec: 599,
  sentenceCount: 10,
  aiMade: false,
  complete: true,
  madeUntilSec: 599,
  pending: null,
};

const aiVideo: VideoSummary = {
  id: "abcdefghijk",
  title: "AI가 만드는 영상",
  channel: "Someone",
  durationSec: 589,
  sentenceCount: 4,
  aiMade: true,
  complete: false,
  madeUntilSec: 80,
  pending: { idx: 2, status: "none", failure: null },
};

const ok: SentenceResult = { correct: true, missed: [], hint: false, revealed: false };
const bad: SentenceResult = { correct: false, missed: [0], hint: false, revealed: false };

function store(id: string, sentenceCount: number | null, pos: number, results: SentenceResult[], at?: number) {
  localStorage.setItem(`dictation-progress:${id}`, JSON.stringify({ pos, results, sentenceCount, at }));
}

const item = (title: string) => screen.getByRole("link", { name: new RegExp(title) });

test("항목마다 썸네일, 영상 길이, 제목, 채널, 문장 수가 보이고 누르면 영상 보기 화면으로 간다", () => {
  render(<VideoList videos={[prepared]} />);
  const link = item(prepared.title);
  expect(link).toHaveAttribute("href", `/videos/${prepared.id}`);
  expect(link.querySelector("img")?.getAttribute("src")).toContain(encodeURIComponent(`i.ytimg.com/vi/${prepared.id}`));
  expect(within(link).getByText("9:59")).toBeInTheDocument();
  expect(within(link).getByText(prepared.title)).toBeInTheDocument();
  expect(within(link).getByText("TED · 문장 10개")).toBeInTheDocument();
});

test("시작하지 않은 영상에는 진행 표시가 없다", () => {
  render(<VideoList videos={[prepared]} />);
  expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  expect(screen.queryByText(/완료/)).not.toBeInTheDocument();
});

test("진행 중인 영상에는 진행 막대와 한 문장 수 / 전체 문장 수가 보인다", () => {
  store(prepared.id, 10, 3, [ok, bad, ok]);
  render(<VideoList videos={[prepared]} />);
  expect(screen.getByRole("progressbar", { name: "받아쓰기 진행" })).toBeInTheDocument();
  expect(screen.getByText("3 / 10")).toBeInTheDocument();
});

test("끝낸 영상에는 완료 · 맞힌 문장 n / N이 보이고 진행 막대는 없다", () => {
  store(prepared.id, 10, 10, [ok, bad, ok, ok, ok, ok, ok, ok, bad, ok]);
  render(<VideoList videos={[prepared]} />);
  expect(screen.getByText("완료 · 맞힌 문장 8 / 10")).toBeInTheDocument();
  expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
});

test("끝까지 만들어지기 전의 AI 영상은 문장 수 없이 받아쓴 시각 / 영상 길이로 진행을 보여 준다", () => {
  store(aiVideo.id, null, 4, [ok, ok, bad, ok], 200);
  render(<VideoList videos={[aiVideo]} />);
  const link = item(aiVideo.title);
  expect(within(link).getByRole("progressbar", { name: "받아쓰기 진행" })).toBeInTheDocument();
  expect(within(link).getByText("3:20 / 9:49")).toBeInTheDocument();
  expect(within(link).queryByText(/문장 4개/)).not.toBeInTheDocument();
  expect(within(link).queryByText("4 / 4")).not.toBeInTheDocument();
  // All made sentences are done, but the video is not finished yet.
  expect(within(link).queryByText(/완료/)).not.toBeInTheDocument();
});

test("끝까지 만들어지지 않은 AI 영상은 문장 수 대신 이어서 준비된다는 안내를 보여 준다", () => {
  const making: VideoSummary = { ...aiVideo, sentenceCount: 0, madeUntilSec: 0, pending: { idx: 0, status: "making", failure: null } };
  render(<VideoList videos={[making]} />);
  expect(within(item(making.title)).getByText("Someone · 연습하면서 이어서 준비돼요")).toBeInTheDocument();
});

test("끝까지 만들어진 AI 영상은 미리 준비한 영상처럼 문장 수 기준으로 진행과 완료를 보여 준다", () => {
  const complete: VideoSummary = { ...aiVideo, complete: true, pending: null };
  store(complete.id, null, 2, [ok, bad], 100);
  const { unmount } = render(<VideoList videos={[complete]} />);
  expect(screen.getByText("Someone · 문장 4개")).toBeInTheDocument();
  expect(screen.getByText("2 / 4")).toBeInTheDocument();
  unmount();

  store(complete.id, null, 4, [ok, bad, ok, ok], 580);
  render(<VideoList videos={[complete]} />);
  expect(screen.getByText("완료 · 맞힌 문장 3 / 4")).toBeInTheDocument();
});

test("영상을 받은 순서대로 모두 목록에 보인다", () => {
  render(<VideoList videos={[prepared, aiVideo]} />);
  const links = screen.getAllByRole("link");
  expect(links.map((l) => l.getAttribute("href"))).toEqual([`/videos/${prepared.id}`, `/videos/${aiVideo.id}`]);
});
