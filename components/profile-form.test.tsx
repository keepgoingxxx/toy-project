import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";

import { ProfileForm } from "./profile-form";

const m = vi.hoisted(() => ({ updateProfile: vi.fn() }));
vi.mock("@/app/settings/actions", () => ({ updateProfile: m.updateProfile }));

beforeEach(() => {
  vi.resetAllMocks();
  m.updateProfile.mockResolvedValue({ status: "success", message: "Saved." });
});

const save = async () => {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
  });
};

test("이메일은 읽기 전용으로 보이고 표시 이름은 현재 값으로 채워지며 50자까지만 입력된다", () => {
  render(<ProfileForm email="me@example.com" displayName="Kim" />);
  expect(screen.getByLabelText("Email")).toHaveValue("me@example.com");
  expect(screen.getByLabelText("Email")).toHaveAttribute("readonly");
  expect(screen.getByLabelText("Display name")).toHaveValue("Kim");
  expect(screen.getByLabelText("Display name")).toHaveAttribute("maxLength", "50");
});

test("저장하면 입력한 표시 이름을 서버 액션에 보내고 성공 메시지를 보여 준다", async () => {
  render(<ProfileForm email="me@example.com" displayName="Kim" />);
  fireEvent.change(screen.getByLabelText("Display name"), { target: { value: "Lee" } });
  await save();
  expect(m.updateProfile).toHaveBeenCalledOnce();
  const [prev, data] = m.updateProfile.mock.calls[0] as [unknown, FormData];
  expect(prev).toEqual({ status: "idle" });
  expect(data.get("display_name")).toBe("Lee");
  expect(screen.getByText("Saved.")).toBeInTheDocument();
});

test("서버가 오류를 돌려주면 오류 메시지를 보여 준다", async () => {
  m.updateProfile.mockResolvedValue({ status: "error", message: "Could not save your profile." });
  render(<ProfileForm email="me@example.com" displayName="Kim" />);
  await save();
  expect(screen.getByRole("alert")).toHaveTextContent("Could not save your profile.");
});

test("저장 중에는 버튼이 'Saving...'으로 바뀌고 누를 수 없다", async () => {
  let resolve!: (value: { status: "success"; message: string }) => void;
  m.updateProfile.mockReturnValue(new Promise((r) => (resolve = r)));
  render(<ProfileForm email="me@example.com" displayName="Kim" />);
  await save();
  expect(screen.getByRole("button", { name: "Saving..." })).toBeDisabled();
  await act(async () => resolve({ status: "success", message: "Saved." }));
  expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
});
