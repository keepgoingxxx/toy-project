import { expect, test } from "vitest";
import { formatDuration } from "./format-duration";

test("초를 분:초 형식으로 쓰고 초는 두 자리로 채운다", () => {
  expect(formatDuration(0)).toBe("0:00");
  expect(formatDuration(5)).toBe("0:05");
  expect(formatDuration(65)).toBe("1:05");
  expect(formatDuration(600)).toBe("10:00");
});

test("한 시간이 넘어도 분으로 이어서 센다", () => {
  expect(formatDuration(3725)).toBe("62:05");
});

test("소수 초는 버린다", () => {
  expect(formatDuration(59.99)).toBe("0:59");
  expect(formatDuration(61.5)).toBe("1:01");
});
