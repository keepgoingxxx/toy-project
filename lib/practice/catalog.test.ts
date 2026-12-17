import { expect, test, vi } from "vitest";

import { getVideo, listVideos } from "./catalog";

const { from } = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ from }) }));

function video(id: string, counts: number[]) {
  return {
    id, title: id, channel: "test", duration_sec: 60, clips_total: counts.length,
    user_video_clips: counts.map((sentence_count, idx) => ({ idx, status: "ready", sentence_count })),
  };
}

function mockRows(data: unknown[], error: Error | null = null) {
  const query = { select: vi.fn().mockReturnThis(), in: vi.fn().mockReturnThis(), order: async () => ({ data, error }) };
  from.mockReturnValueOnce(query);
  return query;
}

test("비어 있지 않은 구간이 하나면 자막 본문을 조회하지 않는다", async () => {
  mockRows([video("one", [3]), video("silent", [0, 4])]);
  expect((await listVideos()).slice(-2).map((v) => v.sentenceCount)).toEqual([3, 4]);
});

test("섞여 오는 자막을 영상별로 병합하고 일부 누락된 영상은 메타데이터 개수를 유지한다", async () => {
  mockRows([video("a", [1, 1]), video("b", [1, 2]), video("c", [1])]);
  const sentence = { text: "Yes.", start: 19, end: 21 };
  const query = mockRows([
    { video_id: "a", idx: 0, sentences: [sentence] },
    { video_id: "b", idx: 0, sentences: [sentence] },
    { video_id: "a", idx: 1, sentences: [sentence] },
  ]);
  expect((await listVideos()).slice(-3).map((v) => v.sentenceCount)).toEqual([1, 3, 1]);
  expect(query.in).toHaveBeenCalledWith("video_id", ["a", "b"]);
});

test("추가 조회 실패가 완료 영상의 문장 수를 0으로 덮어쓰지 않는다", async () => {
  mockRows([video("a", [1, 2])]);
  mockRows([], new Error("offline"));
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    expect((await listVideos()).at(-1)?.sentenceCount).toBe(3);
  } finally {
    log.mockRestore();
  }
});

test("숨긴 영상은 홈에서만 제외하고 기존 연습 링크는 유지한다", async () => {
  const id = "_QdPW8JrYzQ";
  mockRows([video(id, [3])]);
  const ids = (await listVideos()).map((v) => v.id);
  expect(ids).not.toContain(id);
  expect(ids).toContain("eIho2S0ZahI");
  expect((await getVideo(id))?.video.id).toBe(id);
});
