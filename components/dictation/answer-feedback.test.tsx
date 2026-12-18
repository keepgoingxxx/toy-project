import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { expect, test, vi } from "vitest";

import { grade } from "@/lib/practice/grading";
import type { PracticeSentence } from "@/lib/practice/material";

import { AnswerFeedback, type Outcome } from "./answer-feedback";

vi.mock("@/lib/practice/saved-words", () => ({
  findSavedWord: vi.fn(async () => null),
  addSavedWord: vi.fn(),
  removeSavedWord: vi.fn(),
}));

const sentence: PracticeSentence = {
  text: "Don't put it off today, Bob.",
  start: 0,
  end: 3,
  ko: "밥, 오늘 그걸 미루지 마.",
  meanings: { g: ["~하지 마", null, "그것을", null, "", "밥(이름)"], ph: [[[1, 3], "미루다"]] },
};

function Feedback({ outcome, hintUsed = false }: { outcome: Outcome; hintUsed?: boolean }) {
  const [selected, setSelected] = useState<number | null>(null);
  return (
    <AnswerFeedback
      videoId="v"
      index={0}
      sentence={sentence}
      outcome={outcome}
      hintUsed={hintUsed}
      selected={selected}
      onSelect={setSelected}
    />
  );
}

const graded = (input: string): Outcome => ({ kind: "graded", grade: grade(sentence.text, input) });
const word = (name: string) => screen.getByRole("button", { name });
const placeholder = "단어를 누르면 이 문장에서의 뜻을 볼 수 있어요";

test("맞으면 정답이에요와 정답 문장만 보여 주고, 힌트를 썼다면 힌트 사용 배지를 붙인다", () => {
  const { rerender } = render(<Feedback outcome={graded("dont put it off today bob")} />);
  expect(screen.getByText("정답이에요")).toBeInTheDocument();
  expect(screen.queryByText("힌트 사용")).not.toBeInTheDocument();
  expect(screen.queryByText("내 답")).not.toBeInTheDocument();
  expect(screen.getByRole("status")).toHaveTextContent("Don't put it off today, Bob.");
  rerender(<Feedback outcome={graded("dont put it off today bob")} hintUsed />);
  expect(screen.getByText("힌트 사용")).toBeInTheDocument();
});

test("틀리면 아쉬워요와 함께 내 답의 틀린 단어에 취소선, 정답의 놓친 단어에 강조를 보여 준다", () => {
  render(<Feedback outcome={graded("Don't put it of today Bob")} />);
  expect(screen.getByText("아쉬워요")).toBeInTheDocument();
  expect(screen.getByText("내 답")).toBeInTheDocument();
  expect(screen.getByText("정답")).toBeInTheDocument();
  const struck = [...document.querySelectorAll("s")].map((s) => s.textContent);
  expect(struck).toEqual(["of"]);
  expect(word("off")).toHaveClass("missed-word");
  expect(word("put")).not.toHaveClass("missed-word");
});

test("아무 단어도 맞지 않아도 내 답과 정답을 같은 형식으로 보여 준다", () => {
  render(<Feedback outcome={graded("zzz qqq")} />);
  expect(screen.getByText("아쉬워요")).toBeInTheDocument();
  expect([...document.querySelectorAll("s")].map((s) => s.textContent)).toEqual(["zzz", "qqq"]);
  for (const name of ["Don't", "put", "it", "off", "today", "Bob"]) expect(word(name)).toHaveClass("missed-word");
});

test("정답 보기를 하면 정답을 확인했어요와 정답 문장을 보여 준다", () => {
  render(<Feedback outcome={{ kind: "revealed" }} />);
  expect(screen.getByText("정답을 확인했어요")).toBeInTheDocument();
  expect(screen.queryByText("내 답")).not.toBeInTheDocument();
  expect(screen.getAllByRole("button", { pressed: false })).toHaveLength(6);
});

test("아무것도 누르지 않았을 때는 단어를 누르라는 안내가 보이고, 단어를 누르면 이 문장에서의 뜻이 나온다", () => {
  render(<Feedback outcome={{ kind: "revealed" }} />);
  expect(screen.getByText(placeholder)).toBeInTheDocument();
  fireEvent.click(word("Bob"));
  expect(word("Bob")).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByText("밥(이름)")).toBeInTheDocument();
  expect(screen.queryByText(placeholder)).not.toBeInTheDocument();
});

test("떨어진 숙어의 단어를 누르면 숙어 전체가 선택되고 put … off로 표시된다", () => {
  render(<Feedback outcome={graded("Don't put it of today Bob")} />);
  fireEvent.click(word("off"));
  expect(word("put")).toHaveAttribute("aria-pressed", "true");
  expect(word("off")).toHaveAttribute("aria-pressed", "true");
  expect(word("it")).toHaveAttribute("aria-pressed", "false");
  expect(screen.getByText("put … off")).toBeInTheDocument();
  expect(screen.getByText("미루다")).toBeInTheDocument();
});

test("같은 단어나 같은 숙어의 다른 단어를 다시 누르면 선택이 풀린다", () => {
  render(<Feedback outcome={{ kind: "revealed" }} />);
  fireEvent.click(word("put"));
  fireEvent.click(word("off"));
  expect(word("put")).toHaveAttribute("aria-pressed", "false");
  expect(screen.getByText(placeholder)).toBeInTheDocument();

  fireEvent.click(word("it"));
  expect(screen.getByText("그것을")).toBeInTheDocument();
  fireEvent.click(word("it"));
  expect(screen.getByText(placeholder)).toBeInTheDocument();
});

test("다른 단어를 누르면 선택이 그 단어로 바뀐다", () => {
  render(<Feedback outcome={{ kind: "revealed" }} />);
  fireEvent.click(word("put"));
  fireEvent.click(word("Bob"));
  expect(word("put")).toHaveAttribute("aria-pressed", "false");
  expect(word("Bob")).toHaveAttribute("aria-pressed", "true");
  expect(screen.queryByText("미루다")).not.toBeInTheDocument();
});

test("뜻이 빠진 단어를 누르면 뜻을 준비하지 못했어요가 나온다", () => {
  render(<Feedback outcome={{ kind: "revealed" }} />);
  fireEvent.click(word("today"));
  expect(screen.getByText("뜻을 준비하지 못했어요")).toBeInTheDocument();
});

test("문장 부호는 단어 버튼에 넣지 않는다", () => {
  render(<Feedback outcome={{ kind: "revealed" }} />);
  expect(word("today")).toHaveTextContent(/^today$/);
  expect(word("Bob")).toHaveTextContent(/^Bob$/);
});
