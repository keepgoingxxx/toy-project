import { act, fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";

import { LogoutButton } from "./logout-button";

const m = vi.hoisted(() => ({ calls: [] as string[] }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: (to: string) => m.calls.push(`push ${to}`), refresh: () => m.calls.push("refresh") }),
}));
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({ auth: { signOut: async () => void m.calls.push("signOut") } }),
}));

test("로그아웃을 마친 뒤 첫 화면으로 가서 헤더를 새로 그린다", async () => {
  render(<LogoutButton />);
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
  });
  expect(m.calls).toEqual(["signOut", "push /", "refresh"]);
});
