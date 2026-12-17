import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";

import { reviewPage, ReviewPages } from "./review-pages";

test("50건씩 조회하며 1,000건 이후에도 범위가 겹치지 않는다", () => {
  expect(reviewPage("20")).toEqual({ page: 20, from: 950, to: 999 });
  expect(reviewPage("21")).toEqual({ page: 21, from: 1000, to: 1049 });
  for (const value of ["0", "1.1", "-2", "9".repeat(100), ["2"], undefined]) {
    expect(reviewPage(value)).toEqual({ page: 1, from: 0, to: 49 });
  }
});

test("마지막 페이지의 다음 링크와 한 페이지뿐인 목록의 탐색은 숨긴다", () => {
  const view = render(<ReviewPages path="/words" page={1} total={50} />);
  expect(screen.queryByRole("navigation")).toBeNull();
  view.rerender(<ReviewPages path="/words" page={1} total={51} />);
  expect(screen.getByRole("link", { name: "다음" })).toHaveAttribute("href", "/words?page=2");
  view.rerender(<ReviewPages path="/missed" page={2} total={51} />);
  expect(screen.getByRole("link", { name: "이전" })).toHaveAttribute("href", "/missed?page=1");
  expect(screen.queryByRole("link", { name: "다음" })).toBeNull();
});
