import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { clearKey, saveKey } from "@/app/settings/gemini";
import { ApiKeyForm } from "./api-key-form";

vi.mock("@/app/settings/gemini", () => ({ saveKey: vi.fn(), clearKey: vi.fn() }));

test("키를 가려서 입력하고 저장 후 입력란을 숨긴다", async () => {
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
  expect(screen.queryByLabelText("API 키")).not.toBeInTheDocument();
  expect(screen.getByText(/개인 키 사용 중/)).toBeInTheDocument();
});

test("등록된 키를 공개하지 않고 삭제한다", async () => {
  render(<ApiKeyForm configured />);
  expect(screen.queryByLabelText("API 키")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "키 삭제" }));
  expect(await screen.findByRole("status")).toHaveTextContent("삭제했어요");
  expect(clearKey).toHaveBeenCalled();
  expect(screen.getByLabelText("API 키")).toHaveValue("");
});

test("등록 후 교체를 선택할 때만 입력란이 보이고 취소하면 입력값을 폐기한다", async () => {
  render(<ApiKeyForm configured />);
  expect(screen.queryByText(/키 발급받기/)).not.toBeInTheDocument();
  fireEvent.click(screen.getByText("키 교체"));
  fireEvent.change(screen.getByLabelText("API 키"), { target: { value: "discard" } });
  fireEvent.click(screen.getByText("취소"));
  expect(screen.queryByLabelText("API 키")).not.toBeInTheDocument();
  fireEvent.click(screen.getByText("키 교체"));
  const input = screen.getByLabelText("API 키");
  expect(input).toHaveValue("");
  fireEvent.change(input, { target: { value: "replacement" } });
  vi.mocked(saveKey).mockResolvedValueOnce("API 키 형식을 확인해 주세요.");
  fireEvent.click(screen.getByText("확인 후 교체"));
  expect(await screen.findByText("API 키 형식을 확인해 주세요.")).toBeInTheDocument();
  expect(screen.getByText(/개인 키 사용 중/)).toBeInTheDocument();
  fireEvent.click(screen.getByText("확인 후 교체"));
  expect(await screen.findByText(/저장했어요/)).toBeInTheDocument();
  expect(screen.queryByLabelText("API 키")).not.toBeInTheDocument();
});
