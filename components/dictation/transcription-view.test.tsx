import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import type { PendingClip, VideoSummary } from "@/lib/practice/catalog";

import { TranscriptionView } from "./transcription-view";

const mocks = vi.hoisted(() => ({ refresh: vi.fn(), requestClip: vi.fn(), clipRow: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: mocks.refresh, push: vi.fn(), replace: vi.fn() }) }));
vi.mock("@/app/videos/actions", () => ({ requestClip: mocks.requestClip }));
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => {
    const query = {
      select: () => query,
      eq: () => query,
      abortSignal: () => query,
      maybeSingle: () => Promise.resolve({ data: mocks.clipRow(), error: null }),
    };
    return { from: () => query };
  },
}));
vi.mock("./youtube-player", () => ({ YouTubePlayer: () => <div data-testid="player" /> }));

beforeEach(() => {
  vi.resetAllMocks();
  mocks.requestClip.mockResolvedValue({});
});
afterEach(() => vi.useRealTimers());

const base: VideoSummary = {
  id: "abcdefghijk",
  title: "AI가 만드는 영상",
  channel: "Someone",
  durationSec: 589,
  sentenceCount: 0,
  aiMade: true,
  complete: false,
  madeUntilSec: 0,
  pending: { idx: 0, status: "making", failure: null },
};
const withPending = (pending: PendingClip): VideoSummary => ({ ...base, pending });

test("첫 부분을 만드는 중에는 플레이어와 제목, 채널, 길이, 만드는 중 안내가 보이고 문장 연습 시작은 없다", () => {
  render(<TranscriptionView video={base} signedIn />);
  expect(screen.getByTestId("player")).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: base.title })).toBeInTheDocument();
  expect(screen.getByText("Someone · 9:49")).toBeInTheDocument();
  expect(screen.getByText("첫 문장을 준비하고 있어요")).toBeInTheDocument();
  expect(screen.getByText("곧 연습을 시작할 수 있어요. 그동안 영상을 먼저 보세요.")).toBeInTheDocument();
  expect(screen.queryByRole("link", { name: "문장 연습 시작" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "다시 시도" })).not.toBeInTheDocument();
  expect(screen.getByRole("link", { name: "다른 영상 고르기" })).toHaveAttribute("href", "/");
});

test("기다리는 동안 몇 초마다 확인하고, 첫 구간이 나오면 화면을 새로 받아 온다", async () => {
  vi.useFakeTimers();
  mocks.clipRow.mockReturnValue({ status: "making", updated_at: new Date().toISOString() });
  render(<TranscriptionView video={base} signedIn />);
  await act(() => vi.advanceTimersByTimeAsync(3000));
  expect(mocks.clipRow).toHaveBeenCalledTimes(1);
  expect(mocks.refresh).not.toHaveBeenCalled();

  mocks.clipRow.mockReturnValue({ status: "ready", updated_at: new Date().toISOString() });
  await act(() => vi.advanceTimersByTimeAsync(3000));
  expect(mocks.clipRow).toHaveBeenCalledTimes(2);
  expect(mocks.refresh).toHaveBeenCalledTimes(1);
});

test("첫 구간이 실패하면 못 만들었다는 안내와 이유, 로그인한 사용자에게 다시 시도 버튼이 보인다", async () => {
  render(<TranscriptionView video={withPending({ idx: 0, status: "failed", failure: "quota" })} signedIn />);
  expect(screen.getByRole("alert")).toHaveTextContent("문장을 준비하지 못했어요");
  expect(screen.getByText("오늘 AI 사용량을 다 썼어요. 내일 다시 시도해 주세요.")).toBeInTheDocument();
  expect(screen.queryByRole("link", { name: "로그인" })).not.toBeInTheDocument();
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "다시 시도" })));
  expect(mocks.requestClip).toHaveBeenCalledWith(base.id, 0);
});

test("그 밖의 오류로 실패하면 잠시 뒤 다시 시도하라는 이유가 보인다", () => {
  render(<TranscriptionView video={withPending({ idx: 0, status: "failed", failure: "error" })} signedIn />);
  expect(screen.getByText("잠시 뒤 다시 시도해 주세요.")).toBeInTheDocument();
});

test("로그인하지 않은 사용자에게는 실패해도 다시 시도 대신 로그인 버튼이 보인다", () => {
  render(<TranscriptionView video={withPending({ idx: 0, status: "failed", failure: "error" })} signedIn={false} />);
  expect(screen.getByText("문장을 준비하지 못했어요")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "다시 시도" })).not.toBeInTheDocument();
  expect(screen.getByRole("link", { name: "로그인" })).toHaveAttribute(
    "href",
    `/auth/login?next=${encodeURIComponent(`/videos/${base.id}`)}`,
  );
});

test("영어 말소리를 찾지 못한 영상은 그 이유만 보이고 다시 시도와 로그인은 없다", () => {
  render(<TranscriptionView video={{ ...base, complete: true, pending: null }} signedIn />);
  expect(screen.getByText("영어로 말하는 부분을 찾지 못했어요.")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "다시 시도" })).not.toBeInTheDocument();
  expect(screen.queryByRole("link", { name: "로그인" })).not.toBeInTheDocument();
});

test("아직 요청하지 않은 첫 구간은 로그인한 사용자가 열면 바로 만들기를 요청한다", async () => {
  vi.useFakeTimers();
  render(<TranscriptionView video={withPending({ idx: 0, status: "none", failure: null })} signedIn />);
  await act(() => vi.advanceTimersByTimeAsync(0));
  expect(mocks.requestClip).toHaveBeenCalledWith(base.id, 0);
  expect(mocks.refresh).toHaveBeenCalled();
});

test("로그인하지 않은 사용자가 아직 요청하지 않은 영상을 열면 로그인 안내가 보이고 요청하지 않는다", async () => {
  vi.useFakeTimers();
  render(<TranscriptionView video={withPending({ idx: 0, status: "none", failure: null })} signedIn={false} />);
  await act(() => vi.advanceTimersByTimeAsync(0));
  expect(screen.getByText("로그인하면 연습할 문장을 준비할 수 있어요.")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "로그인" })).toBeInTheDocument();
  expect(mocks.requestClip).not.toHaveBeenCalled();
});

test("다시 시도 요청에 로그인이 필요하다는 답이 오면 로그인 버튼으로 바뀐다", async () => {
  mocks.requestClip.mockResolvedValue({ error: "login" });
  render(<TranscriptionView video={withPending({ idx: 0, status: "failed", failure: "error" })} signedIn />);
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "다시 시도" })));
  expect(screen.queryByRole("button", { name: "다시 시도" })).not.toBeInTheDocument();
  expect(screen.getByRole("link", { name: "로그인" })).toBeInTheDocument();
});
