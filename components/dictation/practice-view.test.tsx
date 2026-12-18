import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";

import { saveAccountResult } from "@/lib/practice/account-results";
import { readProgress } from "@/lib/practice/progress";
import { VIDEOS } from "@/lib/practice/videos";

import { PracticeView } from "./practice-view";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(location.search),
}));
vi.mock("@/lib/practice/account-results", () => ({ saveAccountResult: vi.fn().mockResolvedValue("guest") }));

const video = VIDEOS[0];
const first = video.sentences[0];
const n = video.sentences.length;

beforeEach(() => localStorage.clear());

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
