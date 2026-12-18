import type { Trim } from "./segment";

export const issues = {
  first: "첫 단어가 잘려요",
  last: "마지막 단어가 잘려요",
  next: "다음 문장까지 들려요",
  text: "자막과 음성이 달라요",
};
export type Issue = keyof typeof issues;
export type ReviewResult = { error: string } | { correction: Trim | null; heard?: string };
