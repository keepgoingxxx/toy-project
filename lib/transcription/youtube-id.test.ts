import { describe, expect, test } from "vitest";

import { parseVideoId } from "./youtube-id";

describe("parseVideoId", () => {
  test.each([
    ["https://www.youtube.com/watch?v=_QdPW8JrYzQ", "_QdPW8JrYzQ"],
    ["https://youtube.com/watch?v=_QdPW8JrYzQ&t=30s", "_QdPW8JrYzQ"],
    ["https://m.youtube.com/watch?v=_QdPW8JrYzQ", "_QdPW8JrYzQ"],
    ["https://youtu.be/_QdPW8JrYzQ?si=abc", "_QdPW8JrYzQ"],
    ["youtu.be/_QdPW8JrYzQ", "_QdPW8JrYzQ"],
    ["https://www.youtube.com/shorts/_QdPW8JrYzQ", "_QdPW8JrYzQ"],
    ["https://www.youtube.com/embed/_QdPW8JrYzQ", "_QdPW8JrYzQ"],
    ["  _QdPW8JrYzQ  ", "_QdPW8JrYzQ"],
  ])("%s 에서 영상 ID를 읽는다", (input, id) => {
    expect(parseVideoId(input)).toBe(id);
  });

  test.each(["", "hello", "https://vimeo.com/123456", "https://www.youtube.com/watch?v=short", "https://www.youtube.com/@ted"])(
    "%s 는 유튜브 영상 주소가 아니다",
    (input) => {
      expect(parseVideoId(input)).toBeNull();
    },
  );
});
