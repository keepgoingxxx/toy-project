import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";

import { SignUpForm } from "./sign-up-form";

const m = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), signUp: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: m.push, refresh: m.refresh }) }));
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({ auth: { signUp: m.signUp } }),
}));

beforeEach(() => {
  vi.resetAllMocks();
  m.signUp.mockResolvedValue({ data: { session: {} }, error: null });
});

async function signUp({ next, repeat = "secret1" }: { next?: string; repeat?: string } = {}) {
  render(<SignUpForm next={next} />);
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: "me@example.com" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "secret1" } });
  fireEvent.change(screen.getByLabelText("Repeat password"), { target: { value: repeat } });
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Sign up" }));
  });
}

test("비밀번호 입력은 필수이고 6자 이상이어야 한다", () => {
  render(<SignUpForm />);
  for (const label of ["Password", "Repeat password"]) {
    expect(screen.getByLabelText(label)).toBeRequired();
    expect(screen.getByLabelText(label)).toHaveAttribute("minLength", "6");
  }
  expect(screen.getByLabelText("Email")).toBeRequired();
});

test("두 비밀번호가 다르면 가입 요청 없이 오류를 보여 준다", async () => {
  await signUp({ repeat: "secret2" });
  expect(screen.getByText("Passwords do not match.")).toBeInTheDocument();
  expect(m.signUp).not.toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "Sign up" })).toBeEnabled();
});

test("가입하면 바로 로그인된 상태로 같은 사이트의 next 경로로 가고 헤더를 새로 그린다", async () => {
  await signUp({ next: "/videos/abc" });
  expect(m.signUp).toHaveBeenCalledWith({ email: "me@example.com", password: "secret1" });
  expect(m.push).toHaveBeenCalledWith("/videos/abc");
  expect(m.refresh).toHaveBeenCalled();
});

test("다른 사이트로 가는 next는 무시하고 첫 화면으로 간다", async () => {
  await signUp({ next: "https://evil.example.com" });
  expect(m.push).toHaveBeenCalledWith("/");
});

test("가입 오류 메시지를 보여 주고 이동하지 않는다", async () => {
  m.signUp.mockResolvedValue({ data: { session: null }, error: { message: "User already registered" } });
  await signUp();
  expect(screen.getByText("User already registered")).toBeInTheDocument();
  expect(m.push).not.toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "Sign up" })).toBeEnabled();
});

test("세션 없이 가입되면(이메일 확인 켜짐) 설정을 끄라고 안내하고 이동하지 않는다", async () => {
  m.signUp.mockResolvedValue({ data: { session: null }, error: null });
  await signUp();
  expect(screen.getByText(/Turn off Confirm email/)).toBeInTheDocument();
  expect(m.push).not.toHaveBeenCalled();
});

test("가입 요청 중에는 버튼이 바뀌고 누를 수 없다", async () => {
  m.signUp.mockReturnValue(new Promise(() => {}));
  await signUp();
  expect(screen.getByRole("button", { name: "Creating an account..." })).toBeDisabled();
});

test("로그인 링크는 next 경로를 이어서 넘긴다", () => {
  render(<SignUpForm next="/settings" />);
  expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/auth/login?next=%2Fsettings");
});
