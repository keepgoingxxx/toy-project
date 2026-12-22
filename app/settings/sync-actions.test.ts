import { test, expect, vi, beforeEach } from "vitest";
import { loadSync, runWindow, publish } from "./sync-actions";
const m = vi.hoisted(() => ({ rpc: vi.fn(), key: vi.fn(), analyze: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    rpc: m.rpc,
    auth: { getClaims: async () => ({ data: { claims: { sub: "uid" } } }) },
  }),
}));
vi.mock("@/lib/transcription/personal-key", () => ({ personalKey: m.key }));
vi.mock("./sync-api", () => ({ analyze: m.analyze }));
const id = "eIho2S0ZahI";
beforeEach(() => {
  vi.resetAllMocks();
  m.rpc.mockImplementation(async (name: string) => ({
    data:
      name === "membership_status"
        ? "admin"
        : name === "read_video_sync"
          ? { revision: 3, active: [], undo: true }
          : true,
  }));
});
test("관리자가 아니면 유료 호출과 승인 모두 차단한다", async () => {
  m.rpc.mockResolvedValue({ data: "approved" });
  await expect(runWindow(id, 0, "gemini-3.8-flash", 0, new FormData())).rejects.toThrow("관리자");
  await expect(publish(id, 0, null)).rejects.toThrow("관리자");
  expect(m.analyze).not.toHaveBeenCalled();
});
test("개인 키가 없으면 서버 키로 대체하지 않는다", async () => {
  expect(await runWindow(id, 3, "gemini-3.8-flash", 0, new FormData())).toHaveProperty("error");
  expect(m.analyze).not.toHaveBeenCalled();
});
test("오래된 결과는 저장할 수 없고 승인한 시각만 저장하며 복구할 수 있다", async () => {
  const snap = await loadSync(id);
  const c = { index: 0, text: snap.lines[0].text, edges: [14, 14.2, 14.25, 15, 15.1, 16] };
  expect(await publish(id, 2, [c])).toBe(false);
  expect(await publish(id, 3, [c])).toBe(true);
  expect(m.rpc).toHaveBeenLastCalledWith("publish_video_sync", {
    p_id: id,
    p_revision: 3,
    p_changes: [c],
    p_restore: false,
  });
  expect(await publish(id, 3, null)).toBe(true);
  expect(m.rpc).toHaveBeenLastCalledWith("publish_video_sync", expect.objectContaining({ p_restore: true }));
});
