import { beforeEach, expect, test, vi } from "vitest";

const supabase = vi.hoisted(() => ({
  auth: { getClaims: vi.fn() },
  from: vi.fn(),
}));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => supabase }));

import { addSavedWord, findSavedWord, removeSavedWord, type NewSavedWord } from "./saved-words";

/** A query builder whose every method chains and which resolves to `result` when awaited. */
function query(result: unknown) {
  const calls: unknown[][] = [];
  const builder: Record<string, unknown> = {};
  for (const name of ["select", "match", "maybeSingle", "insert", "single", "delete", "eq"]) {
    builder[name] = (...args: unknown[]) => {
      calls.push([name, ...args]);
      return builder;
    };
  }
  builder.then = (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) =>
    Promise.resolve(result).then(resolve, reject);
  return { builder, calls };
}

const entry: NewSavedWord = {
  word: "serendipity",
  meaning: "뜻밖의 발견",
  video_id: "vid",
  sentence_index: 2,
  sentence_text: "It was serendipity.",
  sentence_ko: "뜻밖의 발견이었다.",
};

beforeEach(() => {
  supabase.auth.getClaims.mockReset();
  supabase.from.mockReset();
});

test("로그인하지 않았으면 조회 없이 signed-out을 돌려준다", async () => {
  supabase.auth.getClaims.mockResolvedValue({ data: null });
  await expect(findSavedWord("vid", 2, "serendipity")).resolves.toBe("signed-out");
  expect(supabase.from).not.toHaveBeenCalled();
});

test("같은 영상, 문장, 단어로 저장된 항목의 id를 돌려준다", async () => {
  supabase.auth.getClaims.mockResolvedValue({ data: { claims: { sub: "u" } } });
  const q = query({ data: { id: 7 }, error: null });
  supabase.from.mockReturnValue(q.builder);
  await expect(findSavedWord("vid", 2, "serendipity")).resolves.toBe(7);
  expect(supabase.from).toHaveBeenCalledWith("saved_words");
  expect(q.calls).toContainEqual(["match", { video_id: "vid", sentence_index: 2, word: "serendipity" }]);
});

test("저장된 항목이 없으면 null을 돌려준다", async () => {
  supabase.auth.getClaims.mockResolvedValue({ data: { claims: { sub: "u" } } });
  supabase.from.mockReturnValue(query({ data: null, error: null }).builder);
  await expect(findSavedWord("vid", 2, "serendipity")).resolves.toBeNull();
});

test("조회 오류는 그대로 던진다", async () => {
  supabase.auth.getClaims.mockResolvedValue({ data: { claims: { sub: "u" } } });
  const error = new Error("db down");
  supabase.from.mockReturnValue(query({ data: null, error }).builder);
  await expect(findSavedWord("vid", 2, "serendipity")).rejects.toBe(error);
});

test("단어를 추가하면 새 항목의 id를 돌려준다", async () => {
  const q = query({ data: { id: 11 }, error: null });
  supabase.from.mockReturnValue(q.builder);
  await expect(addSavedWord(entry)).resolves.toBe(11);
  expect(q.calls).toContainEqual(["insert", entry]);
});

test("추가 오류는 그대로 던진다", async () => {
  const error = new Error("duplicate");
  supabase.from.mockReturnValue(query({ data: null, error }).builder);
  await expect(addSavedWord(entry)).rejects.toBe(error);
});

test("id로 항목을 지우고 오류가 나면 던진다", async () => {
  const ok = query({ error: null });
  supabase.from.mockReturnValue(ok.builder);
  await expect(removeSavedWord(5)).resolves.toBeUndefined();
  expect(ok.calls).toContainEqual(["eq", "id", 5]);

  const error = new Error("rls");
  supabase.from.mockReturnValue(query({ error }).builder);
  await expect(removeSavedWord(5)).rejects.toBe(error);
});
