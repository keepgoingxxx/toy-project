import { render, screen } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import Home from "./page";

const { getClaims, listVideos } = vi.hoisted(() => ({
  getClaims: vi.fn(),
  listVideos: vi.fn(async () => [{ id: "one" }, { id: "two" }]),
}));

vi.mock("@/lib/supabase/server", () => ({ createClient: () => ({ auth: { getClaims } }) }));
vi.mock("@/lib/practice/catalog", () => ({ listVideos }));
vi.mock("@/components/dictation/study", () => ({ StudyStats: () => null }));
vi.mock("@/components/dictation/add-video-form", () => ({
  AddVideoForm: ({ signedIn, videos }: { signedIn: boolean; videos: unknown[] }) =>
    <div>{signedIn ? "추가" : "로그인"} {videos.length}</div>,
}));
vi.mock("@/components/dictation/video-list", () => ({
  VideoList: ({ videos }: { videos: { id: string }[] }) =>
    <ul>{videos.map(({ id }) => <li key={id}>{id}</li>)}</ul>,
}));

beforeEach(() => vi.clearAllMocks());

test.each([null, { claims: { sub: "guest-id", is_anonymous: true } }])(
  "비회원은 영상 목록을 조회하거나 전달받지 않는다 (%j)",
  async (data) => {
    getClaims.mockResolvedValue({ data });
    render(await Home());
    expect(listVideos).not.toHaveBeenCalled();
    expect(screen.getByText("로그인 0")).toBeInTheDocument();
    expect(screen.queryByRole("list")).toBeNull();
  },
);

test("로그인한 회원은 기존 영상을 모두 볼 수 있다", async () => {
  getClaims.mockResolvedValue({ data: { claims: { sub: "member" } } });
  render(await Home());
  expect(listVideos).toHaveBeenCalledTimes(1);
  expect(screen.getAllByRole("listitem")).toHaveLength(2);
});
