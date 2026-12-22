import { expect, test } from "@playwright/test";

test("비로그인 홈에서는 로그인 안내만 보이고 연습 영상 목록은 숨긴다", async ({ page }) => {
  await page.goto("/");

  await expect(page.getByRole("heading", { level: 1 })).toHaveText("오늘 들을 영상");
  const main = page.getByRole("main");
  await expect(main.getByText("로그인하면 보고 싶은 영상을 추가할 수 있어요")).toBeVisible();
  await expect(main.getByRole("link", { name: "로그인", exact: true })).toHaveAttribute("href", "/auth/login?next=/");
  await expect(main.locator('a[href^="/videos/"]')).toHaveCount(0);
});
