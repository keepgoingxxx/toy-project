import { afterEach, expect, test, vi } from "vitest";
import { verifyTiming } from "./verify-timing";
import { VIDEOS } from "@/lib/practice/videos";

const line = (start: number, end: number, text = "This is a test.") => ({
  start, end, text, ko: "테스트", meanings: { g: [], ph: [] },
});
const timing = (id: number, start: number, end: number) => ({ id, start, end, matched: true });
const draft = [line(21, 23), line(28, 30, "Next sentence.")];
const run = (rows = draft) => verifyTiming("testvideo01", 1, 120, rows, Date.now() + 90000);
function mock(...answers: unknown[]) {
  vi.stubEnv("GEMINI_API_KEY", "mock");
  vi.stubEnv("GEMINI_MODELS", "mock");
  const fetch = vi.fn<(url: string, options: RequestInit) => Promise<Response>>(async () => {
    const value = answers.shift();
    if (value instanceof Error) throw value;
    if (value instanceof Response) return value;
    return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(value) }] } }] });
  });
  vi.stubGlobal("fetch", fetch);
  return fetch;
}
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

test("시각을 노출하지 않고 id로 대응하며 원문과 뜻은 유지한다", async () => {
  const fetch = mock({ timings: [timing(1, 28.2, 29.8), { ...timing(0, 21.2, 23.5), text: "wrong" }] });
  const rows = await run();
  expect(rows).toEqual([{ ...draft[0], start: 21.2, end: 23.5 }, { ...draft[1], start: 28.2, end: 29.8 }]);
  const parts = JSON.parse(String(fetch.mock.calls[0][1].body)).contents[0].parts;
  expect(parts[1].text).not.toContain('"start":21');
  expect(parts[1].text).not.toContain("테스트");
  expect(fetch).toHaveBeenCalledTimes(1);
});

test("재시도 없이 실패한 검증을 건너뛴다", async () => {
  for (const bad of [new Response("PerMinute", { status: 429 }), new Error("timeout"),
    { timings: [] }, { timings: [timing(0, 21, 23), timing(0, 28, 30)] }, null]) {
    const fetch = mock(bad);
    expect(await run()).toEqual(draft);
    expect(fetch).toHaveBeenCalledTimes(1);
  }
});

test("겹친 문장 두 개만 좁은 범위에서 다시 검증한다", async () => {
  const rows = [line(21, 23), line(22.5, 25), line(40, 42)];
  const fetch = mock({ timings: rows.map((r,i) => timing(i,r.start,r.end)) },
    { timings: [timing(0, 21, 22.8), timing(1, 22.9, 25)] });
  const result = await run(rows);
  expect(result[0].end).toBe(22.8);
  expect(result[1].start).toBe(22.9);
  const parts = JSON.parse(String(fetch.mock.calls[1][1].body)).contents[0].parts;
  expect(parts[0].videoMetadata).toEqual({ startOffset: "18s", endOffset: "28s" });
  expect(parts[1].text).not.toContain('"id":2');
  expect(fetch).toHaveBeenCalledTimes(2);
});

test("범위 이탈·역전·급격한 이동·과속을 거르고 부분 재분석 실패 시 정상 보정은 유지한다", async () => {
  for (const invalid of [timing(0,1,3),timing(0,23,21),timing(0,25,27),timing(0,21,21.3)]) {
    const fetch = mock({ timings: [invalid,timing(1,28.2,30)] }, new Error("timeout"));
    expect(await run()).toEqual([draft[0],{ ...draft[1], start: 28.2 }]);
    expect(fetch).toHaveBeenCalledTimes(2);
  }
});

test("빈 구간에서 두 응답이 일치해야 문장을 추가한다", async () => {
  const review = { timings: [timing(0,21,23),timing(1,28,30)], missing: [{ start:24,end:26,text:"Hello again." }] };
  for (const text of ["Hello again.", "Something else."]) {
    mock(review, { sentences: [{ start:24.1,end:26,ko:"다시 안녕",words:[{w:text,m:"인사"}],phrases:[] }] });
    const rows = await run();
    if (text === "Hello again.") expect(rows.map(r => r.text)).toEqual([draft[0].text,text,draft[1].text]);
    else expect(rows).toEqual(draft);
  }
});

test("시간 부족·무음·기능 비활성화 시 검증 호출 없음", async () => {
  const fetch = mock();
  await verifyTiming("testvideo01",1,120,draft,Date.now()+500);
  await run([]);
  vi.stubEnv("GEMINI_TIMING_REVIEW","off");
  await run();
  expect(fetch).not.toHaveBeenCalled();
});

test("기존 TED 영상의 첫 세 문장에 공개 자막 시각을 모의 응답으로 넣어 복원한다", async () => {
  const reference = VIDEOS[1].sentences.slice(0,3);
  const old = [[12,14],[14,16],[16,20]].map(([start,end], i) => ({ ...reference[i],start,end }));
  const answer = { timings: reference.map((r,i) => timing(i,r.start,r.end)) };
  mock(answer, answer);
  expect(await verifyTiming(VIDEOS[1].id,0,599,old,Date.now()+30000)).toEqual(reference);
});

test("새 구간은 검증이 끝난 후 한 번만 저장하며 2차 호출 실패도 ready로 처리한다", async () => {
  const update = vi.fn().mockReturnThis();
  const table = {
    select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), update,
    single: async () => ({ data: { duration_sec: 120 } }),
    lt: async () => ({ error: null }),
  };
  vi.doMock("@supabase/supabase-js", () => ({ createClient: () => ({ from: () => table }) }));
  try {
    const { makeClips } = await import("./run");
    const answer = { sentences: [{ start: 21, end: 22, ko: "안녕", words: [{ w: "Hello", m: "안녕" }], phrases: [] }] };
    for (const response of [{ timings: [timing(0, 21.2, 22)] }, new Error("timeout")]) {
      update.mockClear();
      const fetch = mock(answer, response);
      await makeClips("mock", "testvideo01", [1], Date.now() + 90000);
      expect(fetch).toHaveBeenCalledTimes(2);
      expect(update).toHaveBeenCalledOnce();
      expect(update.mock.calls[0][0]).toMatchObject({
        status: "ready", failure: null,
        sentences: [{ text: "Hello", ko: "안녕", start: response instanceof Error ? 21 : 21.2 }],
      });
    }
  } finally {
    vi.doUnmock("@supabase/supabase-js");
  }
});

test("큰 이동은 양쪽 경계를 다시 확인하고 검증 실패 시 원래 구간을 유지한다", async () => {
  const first = { timings: [timing(0,22,24), timing(1,28.1,30)] };
  for (const second of [new Error("timeout"), { timings: [timing(0,22,24.5)] }, { timings: [timing(0,21.6,24)] }]) {
    const fetch = mock(first, second);
    expect(await run()).toEqual([draft[0], { ...draft[1], start:28.1 }]);
    expect(fetch).toHaveBeenCalledTimes(2);
  }
  mock(first, { timings: [timing(0,22.1,24.2)] });
  expect((await run())[0]).toEqual({ ...draft[0], start:22.1, end:24.2 });
});

test("11·12번의 연속 이동은 같은 짧은 구간으로 검증하고 이웃과 겹치면 되돌린다", async () => {
  const rows = Array.from({length:12}, (_,i) => line(21 + i*3, 23 + i*3));
  const timings = rows.map((r,i) => timing(i, r.start, r.end));
  timings[10] = timing(10,52,54);
  timings[11] = timing(11,55,57);
  const fetch = mock({timings}, {timings:timings.slice(10)});
  const result = await run(rows);
  expect(result.slice(10).map(r=>r.start)).toEqual([52,55]);
  expect(fetch).toHaveBeenCalledTimes(2);
  mock({timings}, {timings:[timing(10,52,54.2),timing(11,54,56)]});
  expect(await run(rows)).toEqual(rows);
});

test("신규 구간은 단어별 시각으로 양 끝을 맞춰 한 번에 저장할 수 있다",async()=>{
  const edges=[21.1,21.4,21.5,21.7,21.8,22,22.1,23.1];
  const fetch=mock({timings:[{...timing(0,21,23),wordEdges:edges}]});
  expect(await run([draft[0]])).toEqual([{...draft[0],start:21.1,end:23.1,wordEdges:edges}]);
  expect(fetch).toHaveBeenCalledOnce();
  const body=JSON.parse(String(fetch.mock.calls[0][1].body));
  expect(body.generationConfig.responseSchema.properties.timings.items.required).toContain("wordEdges");
});

test("누락·겹침·역전·범위 이탈 단어 시각은 재확인 실패 시 원문을 유지한다", async()=>{
  for(const wordEdges of [[],[21,23],[21,21.5,21.3,21.6,22,22.3,22.4,23],[21,21.5,21.7,21.6,22,22.3,22.4,23],[21,21.5,21.6,21.8,22,22.3,22.4,24]]){
    mock({timings:[{...timing(0,21.1,23.1),wordEdges}]},new Error("timeout"));
    expect(await run([draft[0]])).toEqual([draft[0]]);
  }
});
