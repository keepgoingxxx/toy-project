import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";

import { LoginForm } from "./login-form";

const m = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), signIn: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: m.push, refresh: m.refresh }) }));
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({ auth: { signInWithPassword: m.signIn } }),
}));

beforeEach(() => {
  vi.resetAllMocks();
  m.signIn.mockResolvedValue({ error: null });
});

async function signIn(next?: string) {
  render(<LoginForm next={next} />);
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: "me@example.com" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "secret1" } });
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
  });
}

test("이메일과 비밀번호는 필수 입력이다", () => {
  render(<LoginForm />);
  expect(screen.getByLabelText("Email")).toBeRequired();
  expect(screen.getByLabelText("Password")).toBeRequired();
});

test("입력한 이메일과 비밀번호로 로그인하고 첫 화면으로 간 뒤 헤더를 새로 그린다", async () => {
  await signIn();
  expect(m.signIn).toHaveBeenCalledWith({ email: "me@example.com", password: "secret1" });
  expect(m.push).toHaveBeenCalledWith("/");
  expect(m.refresh).toHaveBeenCalled();
});

test("로그인 뒤 같은 사이트의 next 경로로 돌아간다", async () => {
  await signIn("/videos/abc?from=home");
  expect(m.push).toHaveBeenCalledWith("/videos/abc?from=home");
});

test("다른 사이트로 가는 next는 무시하고 첫 화면으로 간다", async () => {
  await signIn("//evil.example.com/steal");
  expect(m.push).toHaveBeenCalledWith("/");
});

test("로그인 실패 시 오류 메시지를 보여 주고 이동하지 않으며 다시 누를 수 있다", async () => {
  m.signIn.mockResolvedValue({ error: { message: "Invalid login credentials" } });
  await signIn();
  expect(screen.getByText("Invalid login credentials")).toBeInTheDocument();
  expect(m.push).not.toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "Sign in" })).toBeEnabled();
});

test("로그인 요청 중에는 버튼이 'Signing in...'으로 바뀌고 누를 수 없다", async () => {
  let resolve!: (value: { error: null }) => void;
  m.signIn.mockReturnValue(new Promise((r) => (resolve = r)));
  await signIn();
  expect(screen.getByRole("button", { name: "Signing in..." })).toBeDisabled();
  await act(async () => resolve({ error: null }));
  expect(m.push).toHaveBeenCalledWith("/");
});

test("회원가입 링크는 next 경로를 이어서 넘긴다", () => {
  render(<LoginForm next="/videos/a b" />);
  expect(screen.getByRole("link", { name: "Sign up" })).toHaveAttribute(
    "href",
    "/auth/sign-up?next=%2Fvideos%2Fa%20b",
  );
});

test("next가 없으면 회원가입 링크에 next를 붙이지 않는다", () => {
  render(<LoginForm />);
  expect(screen.getByRole("link", { name: "Sign up" })).toHaveAttribute("href", "/auth/sign-up");
});
