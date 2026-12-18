import { beforeEach, expect, test, vi } from "vitest";

import { updateProfile } from "./actions";

const m = vi.hoisted(() => ({
  claims: vi.fn(),
  update: vi.fn(),
  eq: vi.fn(),
  select: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: m.revalidatePath }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getClaims: m.claims },
    from: () => ({ update: m.update }),
  }),
}));

const idle = { status: "idle" } as const;
const form = (entries: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(entries)) data.set(key, value);
  return data;
};

beforeEach(() => {
  vi.resetAllMocks();
  m.claims.mockResolvedValue({ data: { claims: { sub: "user-1" } } });
  m.update.mockReturnValue({ eq: m.eq });
  m.eq.mockReturnValue({ select: m.select });
  m.select.mockResolvedValue({ data: [{ id: "user-1" }], error: null });
});

test("로그인하지 않았으면 저장하지 않고 다시 로그인하라고 안내한다", async () => {
  m.claims.mockResolvedValue({ data: null });
  expect(await updateProfile(idle, form({ display_name: "Kim" }))).toEqual({
    status: "error",
    message: "Sign in again to save your changes.",
  });
  expect(m.update).not.toHaveBeenCalled();
});

test("폼에 다른 id가 있어도 서버가 확인한 사용자 행만 수정한다", async () => {
  await updateProfile(idle, form({ display_name: "Kim", id: "someone-else" }));
  expect(m.eq).toHaveBeenCalledWith("id", "user-1");
});

test("표시 이름 앞뒤 공백을 지우고 저장한 뒤 설정 화면을 다시 그린다", async () => {
  expect(await updateProfile(idle, form({ display_name: "  Kim  " }))).toEqual({
    status: "success",
    message: "Saved.",
  });
  expect(m.update).toHaveBeenCalledWith({ display_name: "Kim" });
  expect(m.revalidatePath).toHaveBeenCalledWith("/settings");
});

test("비운 표시 이름은 null로 저장한다", async () => {
  await updateProfile(idle, form({ display_name: "   " }));
  expect(m.update).toHaveBeenCalledWith({ display_name: null });
  await updateProfile(idle, new FormData());
  expect(m.update).toHaveBeenLastCalledWith({ display_name: null });
});

test("50자를 넘는 표시 이름은 저장하지 않는다", async () => {
  expect(await updateProfile(idle, form({ display_name: "a".repeat(50) }))).toMatchObject({ status: "success" });
  expect(await updateProfile(idle, form({ display_name: "a".repeat(51) }))).toEqual({
    status: "error",
    message: "Display name must be 50 characters or fewer.",
  });
  expect(m.update).toHaveBeenCalledOnce();
});

test("저장 오류나 바뀐 행이 없으면 실패를 알리고 화면을 다시 그리지 않는다", async () => {
  m.select.mockResolvedValueOnce({ data: null, error: { message: "denied" } });
  expect(await updateProfile(idle, form({ display_name: "Kim" }))).toEqual({
    status: "error",
    message: "Could not save your profile.",
  });
  m.select.mockResolvedValueOnce({ data: [], error: null });
  expect(await updateProfile(idle, form({ display_name: "Kim" }))).toMatchObject({ status: "error" });
  expect(m.revalidatePath).not.toHaveBeenCalled();
});
