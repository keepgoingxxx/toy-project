import { beforeEach, expect, test, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { Accounts } from "./users/accounts";
import { TimingPanel } from "./timing/panel";
import { analyzeTiming, saveTiming } from "./timing/actions";
import { users, setBlocked } from "./users/actions";

vi.mock("./timing/actions", () => ({ analyzeTiming: vi.fn(), saveTiming: vi.fn() }));
vi.mock("./users/actions", () => ({ users: vi.fn(), setBlocked: vi.fn() }));
vi.mock("@/components/dictation/youtube-player", () => ({ YouTubePlayer: () => null }));
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal(
    "confirm",
    vi.fn(() => true),
  );
});
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

test("분석 후 자동으로 반영하지 않고 선택한 문장만 저장한다", async () => {
  const current = { start: 2, end: 4 };
  const second = { start: 2.2, end: 4.2 };
  vi.mocked(analyzeTiming).mockResolvedValue({
    usage: { calls: 2, tokens: 90, reported: 2 },
    revision: null,
    firstMs: 1100,
    secondMs: 500,
    warnings: [],
    items: [{ index: 0, source: "a", text: "Good morning", original: current, current, first: current, second }],
  });
  vi.mocked(saveTiming).mockResolvedValue(null);
  render(<TimingPanel videos={[{ id: "testvideo01", title: "TED", durationSec: 90 }]} />);
  click("구간 재분석");
  expect(await screen.findByText(/평균 차이 0.20초/)).toBeInTheDocument();
  expect(saveTiming).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("checkbox", { name: "2차 선택" }));
  click("선택 1개 적용");
  await waitFor(() =>
    expect(saveTiming).toHaveBeenCalledWith("testvideo01", null, [{ ...second, index: 0, source: "a" }]),
  );
  expect(await screen.findByText(/저장했어요/)).toBeInTheDocument();
});

test("관리자 계정의 중지 버튼은 숨기고 일반 계정만 확인 후 중지한다", async () => {
  const account = {
    id: "id",
    email: "user@sample.invalid",
    joined: "2026-01-01",
    last_login: null,
    admin: false,
    blocked: false,
  };
  vi.mocked(setBlocked).mockResolvedValue(true);
  vi.mocked(users).mockResolvedValue({ list: [{ ...account, blocked: true }], more: false });
  render(<Accounts initial={{ list: [account, { ...account, id: "id2", admin: true }], more: false }} />);
  vi.mocked(window.confirm).mockReturnValueOnce(false);
  click("분석 중지");
  expect(setBlocked).not.toHaveBeenCalled();
  click("분석 중지");
  expect(await screen.findByText("분석 허용")).toBeInTheDocument();
  expect(setBlocked).toHaveBeenCalledWith("id", true);
});
