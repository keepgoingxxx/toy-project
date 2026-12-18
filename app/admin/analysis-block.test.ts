import { expect, test, vi } from "vitest";
import { addVideo, requestClip } from "@/app/videos/actions";

const { rpc, refreshSession } = vi.hoisted(() => ({ rpc: vi.fn(), refreshSession: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getClaims: async () => ({ data: { claims: { sub: "member" } } }), refreshSession },
    rpc,
    from: (name: string) => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({
        data: name === "analysis_blocks" ? { user_id: "member" } : null,
      }) }) }),
    }),
  }),
}));

test("분석 중지 계정은 새 영상과 추가 구간 요청을 모두 선점 전에 거부한다", async () => {
  expect(await addVideo("testvideo01", 100)).toEqual({ error: "blocked" });
  expect(await requestClip("testvideo01", 1)).toEqual({ error: "blocked" });
  expect(refreshSession).not.toHaveBeenCalled();
  expect(rpc).not.toHaveBeenCalled();
});
