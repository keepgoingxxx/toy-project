import { expect, test, vi } from "vitest";

import { getVideo, listVideos, reviewMatches, reviewVideos } from "./catalog";
import { practiceIndex } from "./videos";

const { from, rpc } = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ from, rpc }) }));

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

test("병합한 문장 수가 있으면 여러 구간도 자막 본문 없이 정확히 집계한다", async () => {
  const query = mockRows([{ ...video("done", [2, 3]), merged_sentence_count: 4 }]);
  const result = await listVideos();
  expect(result.at(-1)?.sentenceCount).toBe(4);
  expect(query.select.mock.calls[0][0]).not.toContain("sentences");
});

test("AI 영상의 오답과 단어장을 한 번에 조회하고 중복 제거 후 문장 번호와 번역을 찾는다", async () => {
  const id = "testvideo01";
  const a = { text: "Hello.", start: 19, end: 21, ko: "안녕." };
  const b = { text: "Bye.", start: 22, end: 24, ko: "잘 가." };
  const row = video(id, [1, 2]);
  const lookup = vi.fn().mockResolvedValue({
    data: [{ ...row, user_video_clips: row.user_video_clips.map((c, i) => ({ ...c, sentences: i ? [a, b] : [a] })) }],
  });
  from.mockReturnValueOnce({ select: vi.fn().mockReturnThis(), in: lookup });
  const saved = { video_id: id, sentence_index: 2, sentence_text: b.text };
  const videos = await reviewVideos([saved, saved, { video_id: "eIho2S0ZahI" }]);
  expect(lookup).toHaveBeenCalledExactlyOnceWith("id", [id]);
  const sentences = videos.get(id)?.sentences;
  expect(practiceIndex(saved, sentences)).toBe(1);
  expect(sentences?.[1].ko).toBe(b.ko);
  expect(practiceIndex({ ...saved, sentence_text: "Gone" }, sentences)).toBeNull();
});

test("등록자 ID 없이 홈을 조회하고 집계 컬럼이 없는 DB에서도 목록을 표시한다", async () => {
  const first = mockRows([], Object.assign(new Error("missing column"), { code: "42703" }));
  const second = mockRows([video("old", [2])]);
  expect((await listVideos()).at(-1)?.sentenceCount).toBe(2);
  for (const query of [first, second]) expect(query.select.mock.calls[0][0]).not.toMatch(/\*|requested_by/);
  expect(second.select.mock.calls[0][0]).not.toContain("merged_sentence_count");
});

test("복습은 요청한 문장만 조회하고 순서가 바뀐 응답과 누락을 구분한다", async () => {
  const a = { video_id: "testvideo01", sentence_index: 2, sentence_text: "Bye." };
  const b = { ...a, sentence_index: 1, sentence_text: "Gone." };
  rpc.mockResolvedValueOnce({ data: [
    { item: 1, title: "TED", matched_index: null, ko: null },
    { item: 0, title: "TED", matched_index: 0, ko: "잘 가." },
  ] });
  const lookup = await reviewMatches([a, b]);
  expect(rpc).toHaveBeenLastCalledWith("review_sentences", { p_rows: [a, b] });
  expect(lookup.get(a)).toEqual({ title: "TED", at: 0, ko: "잘 가." });
  expect(lookup.get(b)?.at).toBeNull();
});

test("마이그레이션 전에는 기존 조회로 복습 링크를 유지한다", async () => {
  const row = { video_id: "testvideo01", sentence_index: 0, sentence_text: "Hello." };
  rpc.mockResolvedValueOnce({ error: { code: "PGRST202" } });
  const v = video(row.video_id, [1]);
  const data = [{ ...v, user_video_clips: [{ ...v.user_video_clips[0], sentences: [{ text: "Hello.", start: 1, end: 2 }] }] }];
  from.mockReturnValueOnce({ select: vi.fn().mockReturnThis(), in: async () => ({ data }) });
  expect((await reviewMatches([row])).get(row)?.at).toBe(0);
});
