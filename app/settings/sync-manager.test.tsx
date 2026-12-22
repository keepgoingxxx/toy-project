import { render, screen, fireEvent } from "@testing-library/react";
import { test, vi, expect, afterEach } from "vitest";
import { SyncManager } from "./sync-manager";
import { loadSync, publish, runWindow } from "./sync-actions";
vi.mock("./sync-actions", () => ({ loadSync: vi.fn(), publish: vi.fn(), runWindow: vi.fn() }));
vi.mock("@/components/dictation/youtube-player", () => ({ YouTubePlayer: () => null }));
const videos = [
  { id: "eIho2S0ZahI", title: "TED", sentenceCount: 1, durationSec: 60 },
  { id: "testvideo02", title: "Second", sentenceCount: 2, durationSec: 40 },
];
afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});
test("비용 조회와 비교는 게시하지 않으며, 한 편 검토 후 일괄 선택을 허용한다", async () => {
  vi.mocked(loadSync).mockResolvedValue({
    lines: [{ text: "Hello.", start: 1, end: 2 }],
    undo: false,
    revision: 0,
    available: true,
  });
  vi.mocked(runWindow).mockResolvedValue({ changes: [{ index: 0, text: "Hello.", edges: [1.2, 2.1] }] });
  vi.mocked(publish).mockResolvedValue(true);
  vi.spyOn(window, "confirm").mockReturnValue(true);
  render(<SyncManager videos={videos} configured />);
  expect(screen.queryByText(/개인 Gemini 키를 등록하세요/)).not.toBeInTheDocument();
  expect(screen.getAllByRole("radio")).toHaveLength(2);
  fireEvent.click(screen.getByText("싱크 및 예상 비용 조회"));
  const analyze = await screen.findByText("개인 키로 한 편 분석");
  expect(runWindow).not.toHaveBeenCalled();
  fireEvent.click(analyze);
  const btn = await screen.findByText(/비교 완료/);
  expect(publish).not.toHaveBeenCalled();
  expect(runWindow).toHaveBeenCalledTimes(1);
  fireEvent.click(btn);
  expect(screen.getByText("전체 선택")).toBeEnabled();
  fireEvent.click(screen.getByText(/1문장 전체 회원에게 적용/));
  expect(await screen.findByText(/승인했습니다/)).toBeInTheDocument();
  expect(publish).toHaveBeenCalledTimes(1);
});
