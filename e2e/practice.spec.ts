import { expect, test } from "@playwright/test";

test("저장 공간이 부족해도 채점하고 다음 문장으로 넘어간다", async ({ page }) => {
  await page.addInitScript(() => {
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith("dictation-progress:")) throw new DOMException("Full", "QuotaExceededError");
      setItem.call(this, key, value);
    };
  });
  await page.route("https://www.youtube.com/iframe_api", (route) => route.abort());
  await page.goto("/videos/eIho2S0ZahI/practice", { waitUntil: "domcontentloaded" });
  const input = page.getByRole("textbox", { name: "들은 문장" });
  await input.fill("The human voice.");
  await input.press("Enter");
  await expect(page.getByText("정답이에요")).toBeVisible();
  await page.getByRole("button", { name: "다음 문장", exact: true }).click();
  await expect(input).toHaveValue("");
  await expect(page.getByText(/^2 \/ \d+$/)).toBeVisible();
});
