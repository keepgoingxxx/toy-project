import { expect, test } from "@playwright/test";

test("홈 화면이 열리고 연습 영상 목록이 보인다", async ({ page }) => {
  await page.goto("/");

  await expect(page.getByRole("heading", { level: 1 })).toHaveText("오늘 들을 영상");
  await expect(page.getByRole("link", { name: /How to Speak So That People Want to Listen/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Reply to Spam Email/ })).toHaveCount(0);
});
