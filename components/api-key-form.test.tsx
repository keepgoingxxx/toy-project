import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { clearKey, saveKey } from "@/app/settings/gemini";
import { ApiKeyForm } from "./api-key-form";

vi.mock("@/app/settings/gemini", () => ({ saveKey: vi.fn(), clearKey: vi.fn() }));

test("키를 가려서 입력하고 저장 후 입력란을 비운다", async () => {
  render(<ApiKeyForm configured={false} />);
  const input = screen.getByLabelText("API 키");
  expect(input).toHaveAttribute("type", "password");
  expect(input).not.toHaveAttribute("name");
  const button = screen.getByRole("button", { name: "확인 후 저장" });
  expect(button).toBeDisabled();
  fireEvent.change(input, { target: { value: "test-key" } });
  fireEvent.click(button);
  expect(await screen.findByRole("status")).toHaveTextContent("저장했어요");
  expect(saveKey).toHaveBeenCalledWith("test-key");
  expect(input).toHaveValue("");
});

test("등록된 키를 공개하지 않고 삭제한다", async () => {
  render(<ApiKeyForm configured />);
  expect(screen.getByLabelText("API 키")).toHaveValue("");
  fireEvent.click(screen.getByRole("button", { name: "키 삭제" }));
  expect(await screen.findByRole("status")).toHaveTextContent("삭제했어요");
  expect(clearKey).toHaveBeenCalled();
});
