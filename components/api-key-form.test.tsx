import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test } from "vitest";

import { ApiKeyForm } from "./api-key-form";

test("API 키는 가려서 입력받지만 아직 저장하거나 보내지 않는다", () => {
  const { container } = render(<ApiKeyForm />);
  const input = screen.getByLabelText("API 키");
  expect(input).toHaveAttribute("type", "password");
  expect(input).not.toHaveAttribute("name");
  expect(container.querySelector("form")).toBeNull();
  fireEvent.change(input, { target: { value: "AIzaTest" } });
  expect(screen.getByRole("button", { name: "저장 (준비 중)" })).toBeDisabled();
  expect(screen.getByText(/아직 저장되지 않아요/)).toBeInTheDocument();
});
