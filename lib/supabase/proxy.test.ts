import { NextRequest } from "next/server";
import { beforeEach, expect, test, vi } from "vitest";

type SetAll = (cookies: { name: string; value: string; options?: Record<string, unknown> }[]) => void;

const state = vi.hoisted(() => ({
  status: "approved" as string | null,
  claims: null as Record<string, unknown> | null,
  refreshed: [] as { name: string; value: string }[],
}));

vi.mock("@supabase/ssr", () => ({
  createServerClient: (_url: string, _key: string, options: { cookies: { setAll: SetAll } }) => ({
    rpc: async () => ({ data: state.status }),
    auth: {
      getClaims: async () => {
        if (state.refreshed.length) options.cookies.setAll(state.refreshed);
        return { data: state.claims ? { claims: state.claims } : null };
      },
    },
  }),
}));

import { updateSession } from "./proxy";

const request = (path: string) => new NextRequest(new URL(path, "https://app.example.com"));

beforeEach(() => {
  state.status = "approved";
  state.claims = null;
  state.refreshed = [];
});

test("로그인하지 않고 설정 화면에 들어오면 원래 경로를 next로 담아 로그인으로 보낸다", async () => {
  const res = await updateSession(request("/settings?tab=profile"));
  expect(res.status).toBe(307);
  const location = new URL(res.headers.get("location")!);
  expect(location.pathname).toBe("/auth/login");
  expect([...location.searchParams]).toEqual([["next", "/settings"]]);
});

test("설정 아래의 하위 경로도 로그인이 필요하다", async () => {
  const res = await updateSession(request("/settings/account"));
  expect(new URL(res.headers.get("location")!).searchParams.get("next")).toBe("/settings/account");
});

test("설정과 이름만 비슷한 경로와 공개 경로는 로그인 없이 통과한다", async () => {
  for (const path of ["/", "/settingsx", "/practice/abc", "/auth/login"]) {
    const res = await updateSession(request(path));
    expect(res.headers.get("location")).toBeNull();
    expect(res.headers.get("x-middleware-next")).toBe("1");
  }
});

test("로그인한 사용자는 설정 화면을 그대로 통과한다", async () => {
  state.claims = { sub: "user-1" };
  const res = await updateSession(request("/settings"));
  expect(res.headers.get("location")).toBeNull();
  expect(res.headers.get("x-middleware-next")).toBe("1");
});

test("세션 갱신으로 바뀐 쿠키를 통과 응답에 싣는다", async () => {
  state.claims = { sub: "user-1" };
  state.refreshed = [{ name: "sb-token", value: "fresh" }];
  const res = await updateSession(request("/"));
  expect(res.cookies.get("sb-token")?.value).toBe("fresh");
});

test("로그인으로 보낼 때도 세션 갱신으로 바뀐 쿠키를 유지한다", async () => {
  state.refreshed = [{ name: "sb-token", value: "" }];
  const res = await updateSession(request("/settings"));
  expect(res.status).toBe(307);
  expect(res.cookies.get("sb-token")).toMatchObject({ name: "sb-token", value: "" });
});

test("승인 전과 권한 조회 실패 시 대기 화면으로 이동하며 반복 이동하지 않는다", async () => {
  state.claims = { sub: "new" };
  for (const status of ["pending", null]) {
    state.status = status;
    for (const path of ["/", "/settings", "/admin/users", "/videos/demo/practice"]) {
      const res = await updateSession(request(path));
      expect(new URL(res.headers.get("location")!).pathname).toBe("/auth/pending");
    }
    expect((await updateSession(request("/auth/pending"))).status).toBe(200);
  }
});
