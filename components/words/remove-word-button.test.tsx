import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";

import { removeSavedWord } from "@/lib/practice/saved-words";

import { RemoveWordButton } from "./remove-word-button";

const mocks = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: mocks.refresh }) }));
vi.mock("@/lib/practice/saved-words", () => ({ removeSavedWord: vi.fn() }));

beforeEach(() => vi.resetAllMocks());

const button = () => screen.getByRole("button", { name: "put off 단어장에서 삭제" });

test("누르면 그 단어를 지우는 동안 다시 누를 수 없고, 지운 뒤 목록을 새로 받아 온다", async () => {
  const pending = Promise.withResolvers<void>();
  vi.mocked(removeSavedWord).mockReturnValueOnce(pending.promise);
  render(<RemoveWordButton id={7} word="put off" />);
  fireEvent.click(button());
  expect(removeSavedWord).toHaveBeenCalledWith(7);
  expect(button()).toBeDisabled();
  expect(mocks.refresh).not.toHaveBeenCalled();
  await act(async () => pending.resolve());
  expect(mocks.refresh).toHaveBeenCalledTimes(1);
});

test("지우지 못하면 목록을 그대로 두고 다시 누를 수 있다", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.mocked(removeSavedWord).mockRejectedValueOnce(new Error("network"));
  render(<RemoveWordButton id={7} word="put off" />);
  await act(async () => fireEvent.click(button()));
  expect(button()).toBeEnabled();
  expect(mocks.refresh).not.toHaveBeenCalled();
});
