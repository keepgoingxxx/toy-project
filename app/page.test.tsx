import { render, screen, within } from "@testing-library/react";
import { beforeEach, expect, test } from "vitest";

import { VideoList } from "@/components/dictation/video-list";
import type { VideoSummary } from "@/lib/practice/catalog";
import { saveResult } from "@/lib/practice/progress";
import { VIDEOS } from "@/lib/practice/videos";

// The home page is a server component that also reads user-added videos from
// Supabase; the list it renders is tested here with the same summaries.
const video = VIDEOS[0];
const summary = (over: Partial<VideoSummary> = {}): VideoSummary => ({
  id: video.id,
  title: video.title,
  channel: video.channel,
  durationSec: video.durationSec,
  sentenceCount: video.sentences.length,
  aiMade: false,
  complete: true,
  madeUntilSec: video.durationSec,
  pending: null,
  ...over,
});
const Home = () => <VideoList videos={[summary()]} />;
const n = video.sentences.length;
const right = { correct: true, missed: [], hint: false, revealed: false };

beforeEach(() => localStorage.clear());

const item = () => screen.getByRole("link", { name: new RegExp(video.title) });

test("첫 화면에 연습 영상이 목록으로 나오고 항목마다 길이, 제목, 채널, 문장 수가 보인다", () => {
  render(<Home />);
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

test("끝까지 만들어지기 전의 영상은 문장 수 대신 연습하면서 이어서 준비된다는 안내와 시간 기준 진행이 보인다", () => {
  saveResult(video.id, null, 0, right, 200);
  const growing = summary({ aiMade: true, complete: false, sentenceCount: 30, madeUntilSec: 240 });
  render(<VideoList videos={[growing]} />);
  expect(within(item()).getByText("TED · 연습하면서 이어서 준비돼요")).toBeInTheDocument();
  expect(within(item()).getByRole("progressbar")).toBeInTheDocument();
  expect(within(item()).getByText("3:20 / 9:49")).toBeInTheDocument();
});
