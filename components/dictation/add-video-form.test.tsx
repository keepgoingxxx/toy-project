import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { AddVideoForm } from "./add-video-form";

const mocks = vi.hoisted(() => ({
  push: vi.fn(), loadApi: vi.fn(), addVideo: vi.fn(), destroy: vi.fn(), duration: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mocks.push }) }));
vi.mock("@/app/videos/actions", () => ({ addVideo: mocks.addVideo }));
vi.mock("./youtube-player", () => ({ loadApi: mocks.loadApi }));

const id = "eIho2S0ZahI";
let events: { onReady(): void; onError(): void };

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers();
  mocks.loadApi.mockResolvedValue({
    Player: class {
      constructor(_: HTMLElement, options: { events: typeof events }) { events = options.events; }
      destroy = mocks.destroy;
      getDuration = mocks.duration;
    },
  });
  mocks.addVideo.mockResolvedValue({ error: "unplayable" });
});
afterEach(() => vi.useRealTimers());

async function submit(known = false) {
  const view = render(<AddVideoForm signedIn videos={known ? [{ id }] : []} />);
  fireEvent.change(screen.getByRole("textbox"), { target: { value: `https://youtu.be/${id}?si=test` } });
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "추가" })); });
  return view;
}

test("목록의 영상은 재생 시간 조회나 서버 등록 요청 없이 바로 연다", async () => {
  await submit(true);
  expect(mocks.loadApi).not.toHaveBeenCalled();
  expect(mocks.addVideo).not.toHaveBeenCalled();
  expect(mocks.push).toHaveBeenCalledWith(`/videos/${id}`);
});

test("영상 길이 확인 도중 이탈하면 플레이어를 즉시 제거하고 추가 요청을 보내지 않는다", async () => {
  const view = await submit();
  await act(async () => { view.unmount(); });
  expect(mocks.destroy).toHaveBeenCalledOnce();
  await act(async () => { events.onReady(); await vi.advanceTimersByTimeAsync(16000); });
  expect(mocks.addVideo).not.toHaveBeenCalled();
});

test("재생 오류 후에는 예약된 길이 조회를 중단하고 기존 영상 여부만 확인한다", async () => {
  mocks.duration.mockReturnValue(0);
  await submit();
  await act(async () => { events.onReady(); events.onError(); await vi.advanceTimersByTimeAsync(4000); });
  expect(mocks.duration).toHaveBeenCalledOnce();
  expect(mocks.destroy).toHaveBeenCalledOnce();
  expect(mocks.addVideo).toHaveBeenCalledExactlyOnceWith(`https://youtu.be/${id}?si=test`, 0);
});

test("새 영상의 길이가 늦게 준비돼도 등록은 한 번만 한다", async () => {
  mocks.duration.mockReturnValueOnce(0).mockReturnValue(80);
  await submit();
  await act(async () => { events.onReady(); await vi.advanceTimersByTimeAsync(16000); });
  expect(mocks.destroy).toHaveBeenCalledOnce();
  expect(mocks.addVideo).toHaveBeenCalledExactlyOnceWith(`https://youtu.be/${id}?si=test`, 80);
});

test("로그아웃하면 늦게 도착한 재생 시간으로 영상을 등록하지 않는다", async () => {
  const view = await submit();
  view.rerender(<AddVideoForm signedIn={false} videos={[]} />);
  mocks.duration.mockReturnValue(60);
  await act(async () => { events.onReady(); });
  expect(mocks.destroy).toHaveBeenCalledOnce();
  expect(mocks.addVideo).not.toHaveBeenCalled();
});

test("플레이어가 응답하지 않으면 15초 후 정리하고 다시 시도할 수 있다", async () => {
  await submit();
  await act(async () => { await vi.advanceTimersByTimeAsync(15000); });
  expect(mocks.destroy).toHaveBeenCalledOnce();
  expect(screen.getByRole("button", { name: "추가" })).toBeEnabled();
  await act(async () => { events.onReady(); await vi.advanceTimersByTimeAsync(4000); });
  expect(mocks.duration).not.toHaveBeenCalled();
  expect(mocks.addVideo).toHaveBeenCalledOnce();
});
