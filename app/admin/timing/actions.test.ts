import { beforeEach, expect, test, vi } from "vitest";
import { analyzeTiming, saveTiming } from "./actions";
import { users, setBlocked } from "../users/actions";
import { fingerprint, mergeTiming } from "@/lib/practice/timing-overrides";
import { VIDEOS } from "@/lib/practice/videos";

const { db, state } = vi.hoisted(() => {
  const state = { admin: true, manage: false, revision: null as string | null };
  const db = {
    auth: { getClaims: async () => ({ data: { claims: { sub: "me" } } }) },
    from: vi.fn((table: string) => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data:
              table === "timing_admins"
                ? state.admin
                  ? { user_id: "me", manage_users: state.manage }
                  : null
                : { patches: [], revision: state.revision },
          }),
        }),
      }),
      insert: dbInsert,
    })),
    rpc: vi.fn(async () => ({ data: [], error: null })),
  };
  function dbInsert() {
    return { select: () => ({ single: () => ({ data: { revision: "new" } }) }) };
  }
  return { db, state };
});
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => db }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
const video = VIDEOS[1];
const patch = { index: 0, start: 13.8, end: 16, source: fingerprint(video.sentences[0]) };
beforeEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  state.admin = true;
  state.manage = false;
  state.revision = null;
});

test("일반 사용자는 Gemini 호출과 저장 권한이 없다", async () => {
  state.admin = false;
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  expect((await analyzeTiming(video.id, 0)).error).toBeTruthy();
  expect(await saveTiming(video.id, null, [patch])).toBeTruthy();
  expect(fetch).not.toHaveBeenCalled();
  expect(db.from).not.toHaveBeenCalledWith("timing_overrides");
});

test("싱크 관리자는 사용자 이력을 볼 수 없고 관리 권한이 있어야 목록을 가져온다", async () => {
  await expect(users("", 0)).rejects.toThrow();
  expect(await setBlocked("00000000-0000-0000-0000-000000000001", true)).toBe(false);
  expect(db.rpc).not.toHaveBeenCalled();
  state.manage = true;
  expect((await users("someone", 0)).list).toEqual([]);
  expect(db.rpc).toHaveBeenCalledWith("admin_users", { search_text: "someone", page_index: 0 });
});

test("두 분석의 호출 수와 토큰을 합산하고 기존 시각과 분리한다", async () => {
  vi.stubEnv("GEMINI_API_KEY", "mock");
  const lines = video.sentences.filter((r) => r.start < 20);
  const answers = [
    { sentences: [{ start: 13.7, end: 16, words: [{ w: lines[0].text, m: "" }], phrases: [], ko: "" }] },
    { timings: lines.map((r, id) => ({ id, matched: true, start: r.start - 0.05, end: r.end })) },
  ];
  vi.stubGlobal(
    "fetch",
    vi.fn(async () =>
      Response.json({
        candidates: [{ content: { parts: [{ text: JSON.stringify(answers.shift()) }] } }],
        usageMetadata: { totalTokenCount: 42 },
      }),
    ),
  );
  const r = await analyzeTiming(video.id, 0);
  expect(r.usage).toEqual({ calls: 2, tokens: 84, reported: 2 });
  expect(r.items?.[0]).toMatchObject({
    current: { start: 13.96 },
    first: { start: 13.7 },
    second: { start: 13.96 - 0.05 },
  });
  expect(r.items?.[1].first).toBeNull();
});

test("다른 관리자의 수정과 겹침, 원문 변경, 비정상 시각을 거부한다", async () => {
  expect(await saveTiming(video.id, null, [patch])).toBeNull();
  state.revision = "changed";
  expect(await saveTiming(video.id, null, [patch])).toContain("다시 분석");
  for (const invalid of [{ end: 18 }, { end: Infinity }, { start: -1 }, { source: "expired" }]) {
    expect(() => mergeTiming(video.sentences, [{ ...patch, ...invalid }], 599)).toThrow();
  }
  const changed = mergeTiming(video.sentences, [patch], 599);
  expect(changed[0].start).toBe(13.8);
  expect(video.sentences[0].start).toBe(13.96);
  expect(changed[1]).toBe(video.sentences[1]);
});

test("기존 보정 조회는 Gemini 키나 API 호출이 필요 없다", async () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  const result = await analyzeTiming(video.id, 0, false);
  expect(result.items?.length).toBeGreaterThan(0);
  expect(fetch).not.toHaveBeenCalled();
});
