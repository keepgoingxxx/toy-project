import { act, render } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, expect, test, vi } from "vitest";

import { loadApi, type PlayerHandle, YouTubePlayer } from "./youtube-player";

afterEach(() => {
  delete window.YT;
  vi.useRealTimers();
});

test("API 오류와 시간 초과 뒤에는 다시 요청할 수 있다", async () => {
  vi.useFakeTimers();
  const failed = loadApi();
  expect(loadApi()).toBe(failed);
  document.querySelector('script[src="https://www.youtube.com/iframe_api"]')!.dispatchEvent(new Event("error"));
  await expect(failed).rejects.toThrow();
  const retry = loadApi();
  expect(retry).not.toBe(failed);
  vi.advanceTimersByTime(15_000);
  await expect(retry).rejects.toThrow();
});

function mockPlayer(time = () => 0) {
  const destroy = vi.fn();
  const pauseVideo = vi.fn();
  type Options = ConstructorParameters<NonNullable<Window["YT"]>["Player"]>[1];
  let events: Options["events"];
  window.YT = {
    Player: class {
      constructor(_: HTMLElement, options: Options) { events = options.events; }
      playVideo = vi.fn();
      pauseVideo = pauseVideo;
      seekTo = vi.fn();
      setPlaybackRate = vi.fn();
      getCurrentTime = time;
      getDuration = () => 60;
      getPlayerState = () => 1;
      destroy = destroy;
    },
  };
  return { destroy, pauseVideo, events: () => events };
}

test("준비 전에 화면을 떠나도 플레이어를 정리하고 늦은 이벤트를 무시한다", async () => {
  const player = mockPlayer();
  const ready = vi.fn();
  const view = render(<YouTubePlayer videoId="video" onReady={ready} />);
  await act(async () => {});
  view.unmount();
  player.events().onReady();
  expect(player.destroy).toHaveBeenCalledOnce();
  expect(ready).not.toHaveBeenCalled();
});

test("구간 재생 중에만 종료 시각을 감시하고 재생이 끝나면 타이머를 해제한다", async () => {
  vi.useFakeTimers();
  let now = 0;
  const player = mockPlayer(() => now);
  const ref = createRef<PlayerHandle>();
  render(<YouTubePlayer videoId="video" ref={ref} />);
  await act(async () => {});
  player.events().onReady();

  const idle = vi.getTimerCount();
  ref.current!.playSegment(1, 4, 1);
  player.events().onStateChange?.({ data: 1 });
  expect(vi.getTimerCount()).toBe(idle + 1);
  now = 4;
  vi.advanceTimersByTime(100);
  expect(player.pauseVideo).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(idle);
});

test("이전 문장으로 이동할 때 기존 시각과 늦은 일시정지 이벤트가 새 구간을 종료하지 않는다", async () => {
  vi.useFakeTimers();
  let now = 17;
  const player = mockPlayer(() => now);
  const ref = createRef<PlayerHandle>();
  render(<YouTubePlayer videoId="video" ref={ref} />);
  await act(async () => {});
  player.events().onReady();
  ref.current!.playSegment(10, 12, 1);
  vi.advanceTimersByTime(200);
  expect(player.pauseVideo).not.toHaveBeenCalled();
  player.events().onStateChange?.({ data: 2 });
  now = 10.1;
  player.events().onStateChange?.({ data: 1 });
  vi.advanceTimersByTime(100);
  now = 12;
  vi.advanceTimersByTime(40);
  expect(player.pauseVideo).toHaveBeenCalledOnce();
});

test("설정 횟수만큼 재생하고 중단하면 남은 반복도 취소한다", async () => {
  vi.useFakeTimers();
  let now = 0;
  const player = mockPlayer(() => now);
  const ref = createRef<PlayerHandle>();
  render(<YouTubePlayer videoId="video" ref={ref} />);
  await act(async () => {});
  ref.current!.playSegment(1, 4, 1, 2);
  player.events().onReady();
  now = 4;
  vi.advanceTimersByTime(100);
  expect(player.pauseVideo).not.toHaveBeenCalled();
  now = 1;
  vi.advanceTimersByTime(100);
  now = 4;
  vi.advanceTimersByTime(100);
  expect(player.pauseVideo).toHaveBeenCalledOnce();
  ref.current!.playSegment(1, 4, 1, 5);
  ref.current!.stop();
  vi.advanceTimersByTime(5000);
  expect(player.pauseVideo).toHaveBeenCalledTimes(2);
});

test("앞으로 건너뛸 때 지연된 이전 시각과 정지 이벤트가 종료 감시를 해제하지 않는다", async () => {
  vi.useFakeTimers();
  let now = 3;
  const player = mockPlayer(() => now);
  const ref = createRef<PlayerHandle>();
  render(<YouTubePlayer videoId="video" ref={ref} />);
  await act(async () => {});
  player.events().onReady();
  ref.current!.playSegment(12,14,1);
  vi.advanceTimersByTime(150);
  player.events().onStateChange?.({data:2});
  now = 12.1;
  vi.advanceTimersByTime(60);
  now = 14;
  vi.advanceTimersByTime(60);
  expect(player.pauseVideo).toHaveBeenCalledOnce();
});
