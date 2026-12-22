import { act, fireEvent, render, screen } from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { saveAccountResult } from "@/lib/practice/account-results";
import { readProgress, saveResult } from "@/lib/practice/progress";
import { segment, zeroTrim } from "@/lib/practice/segment";
import { VIDEOS } from "@/lib/practice/videos";

import { PracticeView } from "./practice-view";

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => router,
  useSearchParams: () => new URLSearchParams(location.search),
}));
vi.mock("@/lib/practice/account-results", () => ({ saveAccountResult: vi.fn().mockResolvedValue("guest") }));

const video = VIDEOS[0];
const first = video.sentences[0];
const n = video.sentences.length;

beforeEach(() => {
  localStorage.clear();
  router.push.mockClear();
});
afterEach(() => {
  delete window.YT;
});

const input = () => screen.getByRole("textbox", { name: "들은 문장" });
const confirmButton = () => screen.getByRole("button", { name: "확인" });

test("입력이 비어 있거나 공백뿐이면 확인을 누를 수 없다", () => {
  render(<PracticeView video={video} />);
  expect(input()).not.toHaveFocus();
  expect(confirmButton()).toBeDisabled();
  fireEvent.change(input(), { target: { value: "   " } });
  expect(confirmButton()).toBeDisabled();
  fireEvent.change(input(), { target: { value: "hello" } });
  expect(confirmButton()).toBeEnabled();
});

test("Enter는 확인과 같고, 한글 조합을 끝내는 Enter는 확인으로 처리하지 않는다", () => {
  render(<PracticeView video={video} />);
  fireEvent.change(input(), { target: { value: first.text } });
  fireEvent.keyDown(input(), { key: "Enter", isComposing: true });
  expect(screen.queryByText("정답이에요")).not.toBeInTheDocument();
  fireEvent.keyDown(input(), { key: "Enter" });
  expect(screen.getByText("정답이에요")).toBeInTheDocument();
});

test("확인 뒤 Enter를 누르면 다음 문장으로 넘어가고, 확인한 Enter로는 넘어가지 않는다", () => {
  render(<PracticeView video={video} />);
  fireEvent.change(input(), { target: { value: first.text } });
  fireEvent.keyDown(input(), { key: "Enter" });
  expect(screen.getByText("정답이에요")).toBeInTheDocument();
  expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  fireEvent.keyDown(window, { key: "Enter", repeat: true });
  expect(screen.getByText("정답이에요")).toBeInTheDocument();
  fireEvent.keyDown(window, { key: "Enter" });
  expect(screen.queryByText("정답이에요")).not.toBeInTheDocument();
  expect(input()).toHaveValue("");
  expect(input()).toHaveFocus();
  fireEvent.change(document.activeElement!, { target: { value: "next answer" } });
  fireEvent.keyDown(document.activeElement!, { key: "Enter" });
  expect(screen.getByText("아쉬워요")).toBeInTheDocument();
  fireEvent.keyDown(window, { key: "Enter" });
  expect(input()).toHaveFocus();
});

test("맞으면 정답 문장을 보여 주고, 힌트를 썼다면 힌트 사용 배지를 붙이며, 결과와 다음 위치를 저장한다", () => {
  render(<PracticeView video={video} />);
  fireEvent.click(screen.getByRole("button", { name: "힌트" }));
  expect(screen.getByRole("button", { name: "힌트" })).toBeDisabled();
  fireEvent.change(input(), { target: { value: first.text.toUpperCase() } });
  fireEvent.click(confirmButton());
  expect(screen.getByText("힌트 사용")).toBeInTheDocument();
  expect(readProgress(video.id, n)).toEqual({
    pos: 1,
    results: [{ correct: true, missed: [], hint: true, revealed: false }],
    at: first.end,
  });
});

test("확인 뒤에는 다음 문장만 남고 다시 확인할 수 없다", () => {
  render(<PracticeView video={video} />);
  fireEvent.change(input(), { target: { value: "wrong words" } });
  fireEvent.click(confirmButton());
  expect(screen.getByText("아쉬워요")).toBeInTheDocument();
  expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "확인" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "정답 보기" })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "다음 문장" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "다시 듣기" })).toBeInTheDocument();
});

test("정답 보기는 입력 없이 정답 문장을 보여 주고 틀린 문장으로 센다", () => {
  render(<PracticeView video={video} />);
  fireEvent.click(screen.getByRole("button", { name: "정답 보기" }));
  expect(screen.getByText("정답을 확인했어요")).toBeInTheDocument();
  expect(readProgress(video.id, n).results[0]).toEqual({ correct: false, missed: [], hint: false, revealed: true });
});

test("정답 문장의 단어를 누르면 이 문장에서의 뜻이 나오고, 다시 누르면 선택이 풀린다", () => {
  render(<PracticeView video={video} />);
  fireEvent.click(screen.getByRole("button", { name: "정답 보기" }));
  const empty = "단어를 누르면 이 문장에서의 뜻을 볼 수 있어요";
  expect(screen.getByText(empty)).toBeInTheDocument();

  const words = screen.getAllByRole("button", { pressed: false });
  const last = words[words.length - 1];
  fireEvent.click(last);
  expect(last).toHaveAttribute("aria-pressed", "true");
  expect(screen.queryByText(empty)).not.toBeInTheDocument();
  fireEvent.click(last);
  expect(screen.getByText(empty)).toBeInTheDocument();
});

test("AI 다음 문장 대기 중에는 다시 듣기 단축키가 안전하고 준비 후 재생이 가능하다", () => {
  const growth = { complete: false, madeUntilSec: 20, pending: null, signedIn: false };
  const { rerender } = render(<PracticeView video={{ ...video, sentences: [first] }} growth={growth} />);
  fireEvent.click(screen.getByRole("button", { name: "정답 보기" }));
  fireEvent.click(screen.getByRole("button", { name: "다음 문장" }));
  expect(screen.getByRole("button", { name: "다시 듣기" })).toBeDisabled();
  fireEvent.keyDown(window, { code: "KeyR" });
  rerender(<PracticeView video={video} growth={growth} />);
  expect(screen.getByRole("button", { name: "다시 듣기" })).toBeEnabled();
  expect(input()).toHaveValue("");
});

test("다음 문장으로 넘어가도 이전 문장의 계정 저장 실패를 알리고 연습을 유지한다", async () => {
  const save = Promise.withResolvers<"failed">();
  vi.mocked(saveAccountResult).mockReturnValueOnce(save.promise);
  render(<PracticeView video={video} />);
  fireEvent.click(screen.getByRole("button", { name: "정답 보기" }));
  fireEvent.click(screen.getByRole("button", { name: "다음 문장" }));
  save.resolve("failed");
  expect(await screen.findByText(/1번 문장 결과를 계정에 저장하지 못했어요/)).toBeVisible();
  expect(readProgress(video.id, n).pos).toBe(1);
  fireEvent.click(screen.getByRole("button", { name: "닫기" }));
  expect(input()).toBeEnabled();
});

test("문장별 보정은 다음 문장에 섞이지 않고 다시 방문할 때 복원된다", () => {
  const view = render(<PracticeView video={video} />);
  const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
  click("시작 0.1초 앞당기기");
  click("끝 0.1초 늦추기");
  expect(screen.getByText("시작 -0.1초")).toBeInTheDocument();
  expect(screen.getByText("끝 +0.1초")).toBeInTheDocument();
  fireEvent.keyDown(window, { key: "n", code: "KeyN", altKey: true });
  expect(screen.getByText("시작 0.0초")).toBeInTheDocument();
  expect(screen.getByText("끝 0.0초")).toBeInTheDocument();
  view.unmount();
  render(<PracticeView video={video} />);
  expect(screen.getByText("끝 +0.1초")).toBeInTheDocument();
  click("이 문장 보정 초기화");
  expect(screen.getByText("시작 0.0초")).toBeInTheDocument();
});

test("오답 복습에서는 선택한 문장만 이동하며 일반 진도는 유지한다", () => {
  history.replaceState(null, "", "/?review=0,2,2,9999");
  try {
    render(<PracticeView video={video} />);
    expect(screen.getByText("오답 1 / 2")).toBeInTheDocument();
    fireEvent.change(input(), { target: { value: first.text } });
    fireEvent.click(confirmButton());
    fireEvent.click(screen.getByRole("button", { name: "다음 문장" }));
    expect(screen.getByText("오답 2 / 2")).toBeInTheDocument();
    expect(input()).toHaveFocus();
    fireEvent.change(input(), { target: { value: video.sentences[2].text } });
    fireEvent.click(confirmButton());
    expect(screen.getByText("정답이에요")).toBeInTheDocument();
    expect(screen.getByText("복습 마치기")).toBeInTheDocument();
    expect(readProgress(video.id, n).pos).toBe(0);
  } finally { history.replaceState(null, "", "/"); }
});

test("키보드가 뷰포트를 줄이면 입력창을 올리고 포커스 해제 시 여백을 없앤다", () => {
  const viewport = Object.assign(new EventTarget(), { height: 800, offsetTop: 0 });
  const scroll = vi.fn();
  vi.stubGlobal("visualViewport", viewport);
  vi.stubGlobal("scrollBy", scroll);
  try {
    render(<PracticeView video={video} />);
    const field = input();
    vi.spyOn(field, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 440, 320, 92));
    field.focus();
    viewport.height = 400;
    viewport.dispatchEvent(new Event("resize"));
    expect(scroll).toHaveBeenCalledWith(0, 216);
    field.blur();
    expect(field.closest("main")!.style.paddingBottom).toBe("");
  } finally { vi.unstubAllGlobals(); }
});

test("영상 전체 보정은 같은 사용자만 복원하고 초기화하면 제거한다", () => {
  const key = "dictation-sync:me:" + video.id;
  localStorage.setItem(key, JSON.stringify({start:4,end:4}));
  const view = render(<PracticeView video={video} user="me" />);
  const reset = () => screen.getByRole("button", {name:"싱크 되돌리기"});
  expect(reset()).toHaveTextContent("+0.4초");
  view.rerender(<PracticeView video={video} user="other" />);
  expect(reset()).toBeDisabled();
  view.rerender(<PracticeView video={video} user="me" />);
  fireEvent.click(reset());
  expect(localStorage.getItem(key)).toBeNull();
});

test("음성 비교는 저장하지 않고 적용을 선택한 문장만 보정한다", () => {
  history.replaceState(null, "", "/?s=2");
  try {
    render(<PracticeView video={VIDEOS[1]} />);
    const click = (name:string) => fireEvent.click(screen.getByRole("button",{name}));
    click("후보 듣기");
    click("원래 구간 듣기");
    expect(localStorage.length).toBe(0);
    click("이 문장에 적용");
    expect(screen.getByText(/보정 중/)).toBeInTheDocument();
    click("이 문장 보정 초기화");
    expect(screen.queryByText(/보정 중/)).toBeNull();
  } finally { history.replaceState(null, "", "/"); }
});

type PlayerOptions = ConstructorParameters<NonNullable<Window["YT"]>["Player"]>[1];

/** Renders with a fake YouTube player that is ready, so segment playback reaches it. */
async function renderWithPlayer(ui: ReactElement) {
  const yt = { seekTo: vi.fn(), setPlaybackRate: vi.fn(), playVideo: vi.fn(), pauseVideo: vi.fn() };
  let events: PlayerOptions["events"] | undefined;
  window.YT = {
    Player: class {
      constructor(_: HTMLElement, options: PlayerOptions) { events = options.events; }
      playVideo = yt.playVideo;
      pauseVideo = yt.pauseVideo;
      seekTo = yt.seekTo;
      setPlaybackRate = yt.setPlaybackRate;
      getCurrentTime = () => 0;
      getDuration = () => video.durationSec;
      getPlayerState = () => 2;
      destroy = vi.fn();
    },
  };
  const view = render(ui);
  await act(async () => {});
  act(() => events!.onReady());
  return { ...yt, view, events: () => events! };
}

const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const counter = () => screen.getByText(/^\d+ \/ \d+$|번째$/);

test("새 문장에 들어가면 그 구간을 한 번 자동 재생하고, 다시 듣기는 제한 없이 다시 재생하며 재생 중에는 듣는 중으로 바뀐다", async () => {
  const yt = await renderWithPlayer(<PracticeView video={video} />);
  const { start } = segment(video, 0, 0, zeroTrim);
  expect(yt.seekTo).toHaveBeenCalledOnce();
  expect(yt.seekTo).toHaveBeenLastCalledWith(start, true);

  for (let i = 0; i < 4; i++) click("다시 듣기");
  expect(yt.seekTo).toHaveBeenCalledTimes(5);
  expect(yt.seekTo).toHaveBeenLastCalledWith(start, true);

  act(() => yt.events().onStateChange?.({ data: 1 }));
  expect(screen.getByRole("button", { name: "듣는 중" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "다시 듣기" })).not.toBeInTheDocument();

  // Checking stops the segment; the check itself does not replay.
  click("정답 보기");
  expect(screen.getByRole("button", { name: "다시 듣기" })).toBeEnabled();
  expect(yt.seekTo).toHaveBeenCalledTimes(5);

  click("다음 문장");
  expect(yt.seekTo).toHaveBeenCalledTimes(6);
  expect(yt.seekTo).toHaveBeenLastCalledWith(segment(video, 1, 0, zeroTrim).start, true);
});

test("느리게를 켜면 이후 재생이 느린 속도로 나오고, 켜진 상태가 표시되며 다음 문장에서도 유지된다", async () => {
  const yt = await renderWithPlayer(<PracticeView video={video} />);
  expect(yt.setPlaybackRate).toHaveBeenLastCalledWith(1);
  const slow = () => screen.getByRole("button", { name: "느리게" });
  expect(slow()).toHaveAttribute("aria-pressed", "false");
  expect(screen.getByRole("button", { name: "보통" })).toHaveAttribute("aria-pressed", "true");

  fireEvent.click(slow());
  expect(slow()).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("button", { name: "보통" })).toHaveAttribute("aria-pressed", "false");
  click("다시 듣기");
  expect(yt.setPlaybackRate).toHaveBeenLastCalledWith(0.75);

  click("정답 보기");
  click("다음 문장");
  expect(screen.getByText("2 / " + n)).toBeInTheDocument();
  expect(slow()).toHaveAttribute("aria-pressed", "true");
  expect(yt.setPlaybackRate).toHaveBeenLastCalledWith(0.75);
});

test("힌트는 입력창 위에 단어마다 첫 글자와 글자 수를 보여 주고, 문장마다 한 번만 누를 수 있다", () => {
  render(<PracticeView video={video} />);
  expect(screen.getByText("글자 수")).toBeInTheDocument();
  click("힌트");
  const hint = screen.getByText("A f__ y____ a__, I g__ o__ o_ t____ s___ e_____.");
  expect(hint.compareDocumentPosition(input()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(screen.queryByText("글자 수")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "힌트" })).toBeDisabled();

  click("정답 보기");
  click("다음 문장");
  expect(screen.getByRole("button", { name: "힌트" })).toBeEnabled();
});

test("힌트는 하이픈으로 이은 말의 부분마다 첫 글자를 보여 주고 숫자, 문장 부호, 아포스트로피는 그대로 둔다", () => {
  const hintAt = (i: number) => {
    history.replaceState(null, "", `/?s=${i}`);
    const view = render(<PracticeView video={video} />);
    click("힌트");
    const text = screen.getByText((_, el) => el?.tagName === "SPAN" && el.previousElementSibling?.textContent === "힌트").textContent;
    view.unmount();
    return text;
  };
  try {
    const hyphen = video.sentences.findIndex((s) => s.text.startsWith(`"The business is on`));
    const number = video.sentences.findIndex((s) => s.text.includes("10%"));
    expect(hintAt(hyphen)).toBe(`"T__ b_______ i_ o_, I'_ t__-" b___-b_-b_-b_-b_, I s___, "D___, y__ h___ t_ u__ t__ c___!`);
    expect(hintAt(number)).toBe(`Y__ w___ e___ 10% o_ a__ g___ y__ d__________."`);
  } finally { history.replaceState(null, "", "/"); }
});

test("틀리면 아쉬워요와 함께 내 답(틀린 단어에 취소선)과 정답(놓친 단어 강조)을 보여 준다", () => {
  render(<PracticeView video={video} />);
  fireEvent.change(input(), { target: { value: "A few years ago, I got one of these spam emails." } });
  click("확인");
  expect(screen.getByText("아쉬워요")).toBeInTheDocument();
  expect(screen.getByText("내 답")).toBeInTheDocument();
  expect(screen.getByText("정답")).toBeInTheDocument();
  expect(screen.getByText("these").tagName).toBe("S");
  expect(screen.getByRole("button", { name: "those" })).toHaveClass("missed-word");
  expect(readProgress(video.id, n).results[0]).toMatchObject({ correct: false, revealed: false });
});

test("아무 단어도 맞지 않아도 같은 형식으로 내 답과 정답을 보여 준다", () => {
  render(<PracticeView video={video} />);
  fireEvent.change(input(), { target: { value: "zzz qqq" } });
  click("확인");
  expect(screen.getByText("아쉬워요")).toBeInTheDocument();
  expect(screen.getByText("내 답")).toBeInTheDocument();
  expect(screen.getByText("정답")).toBeInTheDocument();
  expect(screen.getByText("zzz").tagName).toBe("S");
});

test("마지막 문장에서는 확인 뒤 다음 문장 대신 결과 보기가 나오고 결과 화면으로 간다", () => {
  history.replaceState(null, "", `/?s=${n - 1}`);
  try {
    render(<PracticeView video={video} />);
    expect(screen.getByText(`${n} / ${n}`)).toBeInTheDocument();
    click("정답 보기");
    expect(screen.queryByRole("button", { name: "다음 문장" })).not.toBeInTheDocument();
    click("결과 보기");
    expect(router.push).toHaveBeenCalledWith(`/videos/${video.id}/result`);
  } finally { history.replaceState(null, "", "/"); }
});

test("브라우저가 자동 재생을 막으면 직접 재생 안내가 나오고, 플레이어를 눌러 재생하면 사라진다", async () => {
  const yt = await renderWithPlayer(<PracticeView video={video} />);
  const notice = "영상을 한 번 직접 눌러 재생해 주세요";
  expect(screen.queryByText(notice)).not.toBeInTheDocument();
  act(() => yt.events().onAutoplayBlocked?.());
  expect(screen.getByText(notice)).toBeVisible();
  act(() => yt.events().onStateChange?.({ data: 1 }));
  expect(screen.queryByText(notice)).not.toBeInTheDocument();
});

test("AI 영상이 끝까지 만들어지기 전에는 n번째와 시각 기준 진행을, 끝난 뒤에는 n / N과 문장 수 기준 진행을 보여 준다", () => {
  const growing = { complete: false, madeUntilSec: 60, pending: null, signedIn: true };
  const view = render(<PracticeView video={{ ...video, sentences: video.sentences.slice(0, 5) }} growth={growing} />);
  const bar = () => screen.getByRole("progressbar", { name: "연습 진행" });
  expect(counter()).toHaveTextContent("1번째");
  expect(Number(bar().getAttribute("aria-valuenow"))).toBeCloseTo((first.start / video.durationSec) * 100);
  click("정답 보기");
  click("다음 문장");
  expect(counter()).toHaveTextContent("2번째");
  expect(Number(bar().getAttribute("aria-valuenow"))).toBeCloseTo((video.sentences[1].start / video.durationSec) * 100);
  view.unmount();

  render(<PracticeView video={video} growth={{ ...growing, complete: true, madeUntilSec: video.durationSec }} />);
  expect(counter()).toHaveTextContent(`2 / ${n}`);
  expect(Number(bar().getAttribute("aria-valuenow"))).toBeCloseTo((1 / n) * 100);
});

/** Practices the only made sentence of a growing AI video and moves on to the one not made yet. */
function reachUnmade(growth: { complete: boolean; madeUntilSec: number; pending: { idx: number; status: "none" | "making" | "failed"; failure: "quota" | "error" | null } | null; signedIn: boolean }) {
  const view = render(<PracticeView video={{ ...video, sentences: [first] }} growth={growth} />);
  click("정답 보기");
  click("다음 문장");
  return view;
}

test("다음 문장이 아직 없으면 입력 대신 준비 중 안내가 보이고, 나오면 그 문장을 자동 재생하며 이어서 연습한다", async () => {
  const growth = { complete: false, madeUntilSec: 20, pending: null, signedIn: true };
  const yt = await renderWithPlayer(<PracticeView video={{ ...video, sentences: [first] }} growth={growth} />);
  click("정답 보기");
  click("다음 문장");
  expect(screen.getByText("다음 문장을 준비하고 있어요")).toBeInTheDocument();
  expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "다시 시도" })).not.toBeInTheDocument();
  expect(screen.queryByRole("link", { name: "로그인" })).not.toBeInTheDocument();
  const calls = yt.seekTo.mock.calls.length;

  yt.view.rerender(<PracticeView video={{ ...video, sentences: video.sentences.slice(0, 2) }} growth={{ ...growth, madeUntilSec: 40 }} />);
  expect(input()).toHaveValue("");
  expect(yt.seekTo).toHaveBeenCalledTimes(calls + 1);
  expect(readProgress(video.id, null).results[0]).toMatchObject({ revealed: true });
});

test("로그인하지 않은 사용자가 만들지 않은 부분에 닿으면 로그인 안내와 로그인 버튼이 보인다", () => {
  reachUnmade({ complete: false, madeUntilSec: 20, pending: { idx: 1, status: "none", failure: null }, signedIn: false });
  expect(screen.getByText("로그인하면 다음 문장을 이어서 준비할 수 있어요.")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "로그인" })).toHaveAttribute(
    "href",
    `/auth/login?next=${encodeURIComponent(`/videos/${video.id}/practice`)}`,
  );
  expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
});

test("다음 구간이 실패하면 이유와 함께 로그인한 사용자에게만 다시 시도가 보이고, 진행은 남는다", () => {
  const failed = (failure: "quota" | "error", signedIn: boolean) =>
    reachUnmade({ complete: false, madeUntilSec: 20, pending: { idx: 1, status: "failed", failure }, signedIn });

  let view = failed("quota", true);
  expect(screen.getByRole("alert")).toHaveTextContent("다음 문장을 준비하지 못했어요");
  expect(screen.getByText("오늘 AI 사용량을 다 썼어요. 내일 다시 시도해 주세요.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "다시 시도" })).toBeEnabled();
  expect(readProgress(video.id, null)).toMatchObject({ pos: 1, results: [{ revealed: true }] });
  view.unmount();
  localStorage.clear();

  view = failed("error", true);
  expect(screen.getByText("잠시 뒤 다시 시도해 주세요.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "다시 시도" })).toBeInTheDocument();
  view.unmount();
  localStorage.clear();

  failed("error", false);
  expect(screen.getByRole("alert")).toHaveTextContent("다음 문장을 준비하지 못했어요");
  expect(screen.queryByRole("button", { name: "다시 시도" })).not.toBeInTheDocument();
  expect(screen.getByRole("link", { name: "로그인" })).toBeInTheDocument();
});

test("이어서 하기는 저장된 다음 문장부터 시작하고, 확인하지 않고 나간 문장은 입력 없이 그 문장부터 다시 시작한다", () => {
  saveResult(video.id, n, 0, { correct: true, missed: [], hint: false, revealed: false }, first.end);
  saveResult(video.id, n, 1, { correct: false, missed: [], hint: false, revealed: true }, video.sentences[1].end);
  const view = render(<PracticeView video={video} />);
  expect(counter()).toHaveTextContent(`3 / ${n}`);
  fireEvent.change(input(), { target: { value: "half typed" } });
  view.unmount();

  render(<PracticeView video={video} />);
  expect(counter()).toHaveTextContent(`3 / ${n}`);
  expect(input()).toHaveValue("");
});

test("단축키: X·V·B는 속도, R은 다시 듣기, Ctrl/Alt+N·P는 문장 이동이며 입력 중 일반 키는 무시하고 Alt 조합만 받는다", async () => {
  const yt = await renderWithPlayer(<PracticeView video={video} />);
  const pressed = (name: string) => screen.getByRole("button", { name }).getAttribute("aria-pressed");

  fireEvent.keyDown(window, { key: "x", code: "KeyX" });
  expect(pressed("느리게")).toBe("true");
  fireEvent.keyDown(window, { key: "b", code: "KeyB" });
  expect(pressed("빠르게")).toBe("true");

  // Plain keys type into the answer box and do not change anything.
  expect(fireEvent.keyDown(input(), { key: "v", code: "KeyV" })).toBe(true);
  expect(pressed("빠르게")).toBe("true");
  fireEvent.keyDown(input(), { key: "v", code: "KeyV", altKey: true });
  expect(pressed("보통")).toBe("true");

  const plays = yt.seekTo.mock.calls.length;
  fireEvent.keyDown(window, { key: "r", code: "KeyR" });
  expect(yt.seekTo).toHaveBeenCalledTimes(plays + 1);
  fireEvent.keyDown(input(), { key: "r", code: "KeyR" });
  expect(yt.seekTo).toHaveBeenCalledTimes(plays + 1);
  fireEvent.keyDown(input(), { key: "r", code: "KeyR", altKey: true });
  expect(yt.seekTo).toHaveBeenCalledTimes(plays + 2);
  // A Korean IME composition is not a shortcut.
  fireEvent.keyDown(window, { key: "x", code: "KeyX", isComposing: true });
  expect(pressed("보통")).toBe("true");

  fireEvent.keyDown(window, { key: "n", code: "KeyN", ctrlKey: true });
  expect(counter()).toHaveTextContent(`2 / ${n}`);
  fireEvent.keyDown(input(), { key: "p", code: "KeyP", altKey: true });
  expect(counter()).toHaveTextContent(`1 / ${n}`);
  fireEvent.keyDown(window, { key: "p", code: "KeyP", ctrlKey: true });
  expect(counter()).toHaveTextContent(`1 / ${n}`);
});

test("별은 그대로 두고 입력한 실제 글자에 색을 표시하며 스크롤을 맞춘다", () => {
  render(<PracticeView video={VIDEOS[1]} />);
  const mask = screen.getByLabelText("단어 3개");
  const field = input();
  fireEvent.change(field, {target:{value:"tha"}});
  expect(mask.textContent).toBe("*** ***** *****");
  expect(mask.children).toHaveLength(0);
  const mirror = field.nextElementSibling!;
  expect(mirror).toHaveAttribute("aria-hidden","true");
  expect(mirror.textContent).toBe("tha");
  expect(mirror.children[0]).toHaveClass("text-green-700","dark:text-green-400");
  expect(mirror.children[0].textContent).toBe("th");
  expect(mirror.children[1]).toHaveClass("text-red-700","dark:text-red-400");
  expect(mirror.children[1].textContent).toBe("a");
  fireEvent.change(field,{target:{value:"The\nhuman"}});
  expect(mirror.textContent).toBe("The\nhuman");
  expect(mirror.querySelector(".text-red-700")).toBeNull();
  fireEvent.scroll(field,{target:{scrollTop:35}});
  expect(mirror.scrollTop).toBe(35);
  fireEvent.change(field,{target:{value:""}});
  expect(field.nextElementSibling).toBeNull();
});

test("오타 차단 설정이 유지되고 잘못된 키 뒤에도 연속으로 입력한다", () => {
  const view = render(<PracticeView video={VIDEOS[1]} />);
  const toggle = () => screen.getByRole("checkbox",{name:"오타 입력 막기"});
  expect(toggle()).not.toBeChecked();
  fireEvent.click(toggle());
  expect(input()).toHaveFocus();
  fireEvent.change(input(),{target:{value:"th"}});
  fireEvent.change(input(),{target:{value:"tha"}});
  expect(input()).toHaveValue("th");
  expect(screen.getByText("틀린 글자는 입력되지 않아요.")).toBeInTheDocument();
  fireEvent.change(input(),{target:{value:"the"}});
  expect(input()).toHaveValue("the");
  view.unmount();
  render(<PracticeView video={VIDEOS[1]} />);
  expect(toggle()).toBeChecked();
  fireEvent.compositionStart(input());
  fireEvent.change(input(),{target:{value:"한"}});
  expect(input()).toHaveValue("한");
  fireEvent.compositionEnd(input());
  expect(input()).toHaveValue("");
  fireEvent.click(toggle());
  fireEvent.change(input(),{target:{value:"tha"}});
  expect(input()).toHaveValue("tha");
});

test.each(["Enter", "다음 문장"])("한글 해석 뒤 첫 터치로 정답을 보고 %s 한 번으로 이동한다", (action) => {
  render(<PracticeView video={video} />);
  input().focus();
  for (const name of ["한글 해석", "정답 보기"]) {
    const button = screen.getByRole("button", { name });
    // 클릭 전에 입력창이 포커스를 잃으면 모바일 키보드가 먼저 닫혀 버튼이 이동한다.
    expect(fireEvent.pointerDown(button, { pointerType: "touch", cancelable: true })).toBe(false);
    expect(input()).toHaveFocus();
    fireEvent.pointerUp(button, { pointerType: "touch" });
    fireEvent.click(button);
    if (name === "한글 해석") expect(screen.getByText("해석")).toBeInTheDocument();
  }
  expect(screen.getByText("정답을 확인했어요")).toBeInTheDocument();
  expect(readProgress(video.id, n).results[0]).toMatchObject({ hint: true, revealed: true, correct: false });
  if (action === "Enter") fireEvent.keyDown(window, { key: "Enter" });
  else click(action);
  expect(input()).toHaveFocus();
  expect(screen.queryByText("해석")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "한글 해석" })).toBeEnabled();
});
