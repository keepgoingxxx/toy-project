import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { addVideo, requestClip } from "./actions";

const m = vi.hoisted(() => ({
  claims: vi.fn(),
  refresh: vi.fn(),
  existing: vi.fn(),
  insert: vi.fn(),
  rpc: vi.fn(),
  after: vi.fn(),
  makeClips: vi.fn(),
  findVideo: vi.fn(),
  fetch: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw Object.assign(new Error("NEXT_REDIRECT"), { url });
  },
}));
vi.mock("next/server", () => ({ after: m.after }));
vi.mock("@/lib/practice/videos", () => ({ findVideo: m.findVideo }));
vi.mock("@/lib/transcription/run", () => ({ makeClips: m.makeClips }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getClaims: m.claims, refreshSession: m.refresh },
    rpc: m.rpc,
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: m.existing }) }),
      insert: m.insert,
    }),
  }),
}));

const id = "eIho2S0ZahI";
const url = `https://youtu.be/${id}?si=test`;

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal("fetch", m.fetch);
  m.findVideo.mockReturnValue(undefined);
  m.existing.mockResolvedValue({ data: null });
  m.claims.mockResolvedValue({ data: { claims: { sub: "user-1" } } });
  m.refresh.mockResolvedValue({ data: { session: { access_token: "token" } } });
  m.fetch.mockResolvedValue(
    new Response(JSON.stringify({ title: "Talk", author_name: "TED" }), { status: 200 }),
  );
  m.insert.mockResolvedValue({ error: null });
  m.rpc.mockResolvedValue({ data: true, error: null });
});
afterEach(() => vi.unstubAllGlobals());

/** Runs the action and returns where it redirected, or its returned value. */
async function run(input = url, durationSec = 300) {
  try {
    return await addVideo(input, durationSec);
  } catch (err) {
    if (err instanceof Error && err.message === "NEXT_REDIRECT") return { redirect: (err as { url?: string }).url };
    throw err;
  }
}

test("유튜브 주소가 아니면 아무것도 조회하지 않고 invalid를 돌려준다", async () => {
  expect(await run("https://example.com/watch?v=abc")).toEqual({ error: "invalid" });
  expect(m.existing).not.toHaveBeenCalled();
  expect(m.insert).not.toHaveBeenCalled();
});

test("미리 준비한 영상이면 새로 만들지 않고 그 영상 화면으로 간다", async () => {
  m.findVideo.mockReturnValue({ id });
  expect(await run()).toEqual({ redirect: `/videos/${id}` });
  expect(m.insert).not.toHaveBeenCalled();
});

test("이미 추가된 영상이면 로그인 여부와 길이에 상관없이 새로 만들지 않고 그 영상 화면으로 간다", async () => {
  m.existing.mockResolvedValue({ data: { id } });
  m.claims.mockResolvedValue({ data: null });
  expect(await run(url, 0)).toEqual({ redirect: `/videos/${id}` });
  expect(m.insert).not.toHaveBeenCalled();
  expect(m.rpc).not.toHaveBeenCalled();
});

test("로그인하지 않은 요청은 영상을 만들지 않고 login 오류를 돌려준다", async () => {
  m.claims.mockResolvedValue({ data: null });
  expect(await run()).toEqual({ error: "login" });
  expect(m.fetch).not.toHaveBeenCalled();
  expect(m.insert).not.toHaveBeenCalled();
});

test("10분을 넘는 영상은 too_long으로 거절하고 만들기를 시작하지 않는다", async () => {
  expect(await run(url, 600.5)).toEqual({ error: "too_long" });
  expect(m.insert).not.toHaveBeenCalled();
  expect(m.rpc).not.toHaveBeenCalled();
});

test("정확히 10분인 영상은 받아들인다", async () => {
  expect(await run(url, 600)).toEqual({ redirect: `/videos/${id}` });
  expect(m.insert).toHaveBeenCalledWith(expect.objectContaining({ duration_sec: 600, clips_total: 11 }));
});

test("브라우저가 재생 시간을 얻지 못했으면 unplayable로 거절한다", async () => {
  expect(await run(url, 0)).toEqual({ error: "unplayable" });
  expect(await run(url, Number.NaN)).toEqual({ error: "unplayable" });
  expect(m.fetch).not.toHaveBeenCalled();
});

test("임베드할 수 없는 영상(oEmbed 실패)은 unplayable로 거절하고 만들지 않는다", async () => {
  m.fetch.mockResolvedValue(new Response("Unauthorized", { status: 401 }));
  expect(await run()).toEqual({ error: "unplayable" });
  m.fetch.mockRejectedValue(new Error("network"));
  expect(await run()).toEqual({ error: "unplayable" });
  expect(m.insert).not.toHaveBeenCalled();
});

test("새 토큰을 받지 못하면 login 오류를 돌려준다", async () => {
  m.refresh.mockResolvedValue({ data: { session: null } });
  expect(await run()).toEqual({ error: "login" });
  expect(m.insert).not.toHaveBeenCalled();
});

test("확인을 통과하면 영상을 저장하고 앞 두 구간을 선점해 응답 뒤에 만든 다음 영상 화면으로 간다", async () => {
  expect(await run(url, 299.2)).toEqual({ redirect: `/videos/${id}` });
  expect(m.insert).toHaveBeenCalledWith({
    id,
    title: "Talk",
    channel: "TED",
    duration_sec: 300,
    clips_total: 6,
    requested_by: "user-1",
  });
  expect(m.rpc).toHaveBeenCalledTimes(2);
  expect(m.rpc).toHaveBeenCalledWith("claim_user_video_clip", { p_video_id: id, p_idx: 0 });
  expect(m.rpc).toHaveBeenCalledWith("claim_user_video_clip", { p_video_id: id, p_idx: 1 });
  expect(m.makeClips).not.toHaveBeenCalled();
  m.after.mock.calls[0][0]();
  expect(m.makeClips).toHaveBeenCalledWith("token", id, [0, 1], expect.any(Number));
});

test("20초 이하 영상은 구간이 하나뿐이라 한 구간만 선점한다", async () => {
  await run(url, 15);
  expect(m.rpc).toHaveBeenCalledOnce();
});

test("방금 다른 사람이 같은 영상을 추가했으면(23505) 구간을 다시 요청하지 않고 영상 화면으로 간다", async () => {
  m.insert.mockResolvedValue({ error: { code: "23505" } });
  expect(await run()).toEqual({ redirect: `/videos/${id}` });
  expect(m.rpc).not.toHaveBeenCalled();
  expect(m.after).not.toHaveBeenCalled();
});

test("그 밖의 저장 오류는 그대로 던진다", async () => {
  const error = { code: "42501", message: "denied" };
  m.insert.mockResolvedValue({ error });
  await expect(addVideo(url, 300)).rejects.toBe(error);
});

test("첫 구간 선점이 실패해도 영상 화면으로 보내 그 화면에서 다시 시도할 수 있게 한다", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  m.rpc.mockResolvedValue({ data: null, error: new Error("rpc") });
  expect(await run()).toEqual({ redirect: `/videos/${id}` });
  expect(m.after).not.toHaveBeenCalled();
});

test("다음 구간 선점이 실패해도 이미 선점한 첫 구간은 만든다", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  m.rpc.mockResolvedValueOnce({ data: true, error: null }).mockResolvedValueOnce({ data: null, error: new Error("rpc") });
  await run();
  m.after.mock.calls[0][0]();
  expect(m.makeClips).toHaveBeenCalledWith("token", id, [0], expect.any(Number));
});

test("requestClip: 로그인하지 않았거나 토큰을 받지 못하면 구간을 선점하지 않는다", async () => {
  m.claims.mockResolvedValueOnce({ data: null });
  expect(await requestClip(id, 3)).toEqual({ error: "login" });
  m.refresh.mockResolvedValueOnce({ data: { session: null } });
  expect(await requestClip(id, 3)).toEqual({ error: "login" });
  expect(m.rpc).not.toHaveBeenCalled();
});

test("requestClip: 선점에 성공한 구간만 응답 뒤에 만든다", async () => {
  expect(await requestClip(id, 3)).toEqual({});
  expect(m.rpc).toHaveBeenCalledWith("claim_user_video_clip", { p_video_id: id, p_idx: 3 });
  m.after.mock.calls[0][0]();
  expect(m.makeClips).toHaveBeenCalledWith("token", id, [3], expect.any(Number));
});

test("requestClip: 다른 사람이 이미 만들고 있는 구간은 두 번 만들지 않는다", async () => {
  m.rpc.mockResolvedValue({ data: false, error: null });
  expect(await requestClip(id, 3)).toEqual({});
  expect(m.after).not.toHaveBeenCalled();
  expect(m.makeClips).not.toHaveBeenCalled();
});

test("requestClip: 구간 선점 오류는 호출한 쪽에 던진다", async () => {
  const error = new Error("rpc");
  m.rpc.mockResolvedValue({ data: null, error });
  await expect(requestClip(id, 3)).rejects.toBe(error);
});
