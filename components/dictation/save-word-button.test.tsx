import { act, fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";

import { addSavedWord } from "@/lib/practice/saved-words";
import { SaveWordButton } from "./save-word-button";

vi.mock("@/lib/practice/saved-words", () => ({
  findSavedWord: vi.fn(async () => null),
  addSavedWord: vi.fn(),
}));

test("이전 단어의 저장 응답이 늦어도 새 단어의 버튼이 유지된다", async () => {
  const pending = Promise.withResolvers<number>();
  vi.mocked(addSavedWord).mockReturnValueOnce(pending.promise);
  const entry = { word: "one", meaning: "하나", video_id: "v", sentence_index: 0, sentence_text: "one two", sentence_ko: "하나 둘" };
  const { rerender } = render(<SaveWordButton entry={entry} />);
  fireEvent.click(await screen.findByRole("button"));
  rerender(<SaveWordButton entry={{ ...entry, word: "two" }} />);
  await screen.findByRole("button");
  await act(async () => pending.resolve(1));
  expect(screen.getByRole("button", { pressed: false })).toBeEnabled();
});
