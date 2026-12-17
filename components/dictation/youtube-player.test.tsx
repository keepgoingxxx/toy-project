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

function mockPlayer() {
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
      getCurrentTime = () => 4;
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
  const player = mockPlayer();
  const ref = createRef<PlayerHandle>();
  render(<YouTubePlayer videoId="video" ref={ref} />);
  await act(async () => {});
  player.events().onReady();
  const idle = vi.getTimerCount();
  ref.current!.playSegment(1, 4, 1);
  player.events().onStateChange?.({ data: 1 });
  expect(vi.getTimerCount()).toBe(idle + 1);
  vi.advanceTimersByTime(100);
  expect(player.pauseVideo).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(idle);
});
