import { expect, test } from "@playwright/test";

import material from "../lib/practice/data/eIho2S0ZahI.json";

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

test("일부 오답 기록이 손상되어도 결과에서 복습하고 다시 시작할 수 있다", async ({ page }) => {
  await page.route("https://www.youtube.com/iframe_api", (route) => route.abort());
  await page.addInitScript((count) => {
    const key = "dictation-progress:eIho2S0ZahI";
    if (localStorage.getItem(key)) return;
    const right = { correct: true, missed: [], hint: false, revealed: false };
    const results = Array(count).fill(right);
    results[0] = { ...right, correct: false, missed: {} };
    localStorage.setItem(key, JSON.stringify({ sentenceCount: count, pos: count, results }));
  }, material.sentences.length);
  await page.goto("/videos/eIho2S0ZahI/result", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("listitem")).toHaveCount(1);
  await expect(page.getByText(material.sentences[0].text)).toBeVisible();
  await page.getByRole("button", { name: "처음부터 다시" }).click();
  await expect(page.getByRole("textbox", { name: "들은 문장" })).toBeVisible();
  await expect(page.getByText(/^1 \/ \d+$/)).toBeVisible();
});

test("정답 단어에 포커스한 상태에서 Enter는 문장을 넘기지 않고 뜻을 열고 닫는다", async ({ page }) => {
  await page.route("**/iframe_api", (route) => route.abort());
  await page.goto("/videos/eIho2S0ZahI/practice?s=0");
  await page.getByRole("button", { name: "정답 보기" }).click();
  const word = page.getByRole("button", { name: "human", exact: true });
  await word.press("Enter");
  await expect(word).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("인간의", { exact: true })).toBeVisible();
  await word.press("Enter");
  await expect(word).toHaveAttribute("aria-pressed", "false");
  await page.getByRole("button", { name: "다음 문장", exact: true }).press("Enter");
  await expect(page.getByText(/^2 \/ \d+$/)).toBeVisible();
});

test("Alt+N과 Alt+P로 이동하면 새 입력창에 바로 타이핑할 수 있다", async ({ page }) => {
  await page.route("**/iframe_api", (route) => route.abort());
  await page.goto("/videos/eIho2S0ZahI/practice?s=0");
  const input = page.getByRole("textbox", { name: "들은 문장" });
  await input.focus();
  for (const [key, counter] of [["Alt+n", /^2 \/ \d+$/], ["Alt+p", /^1 \/ \d+$/]] as const) {
    await page.keyboard.press(key);
    await expect(page.getByText(counter)).toBeVisible();
    await expect(input).toBeFocused();
    await page.keyboard.type("hello");
    await expect(input).toHaveValue("hello");
  }
});
