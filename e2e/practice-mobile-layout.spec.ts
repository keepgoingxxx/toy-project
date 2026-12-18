import { expect, test } from "@playwright/test";

for (const width of [320, 344, 360, 412]) {
  test(`모바일 받아쓰기 ${width}px에서 영상과 조작 버튼을 가리지 않는다`, async ({ page }) => {
    await page.setViewportSize({ width, height: 740 });
    await page.emulateMedia({ colorScheme: width === 344 ? "dark" : "light" });
    await page.route("**/iframe_api", route => route.fulfill({ contentType: "text/javascript", body: "" }));
    await page.goto("/videos/eIho2S0ZahI/practice");
    const field = page.getByRole("textbox", { name: "들은 문장" });
    await expect(field).toBeVisible();
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    const player = page.locator(".practice-player");
    const repeat = page.getByLabel("문장 반복 횟수");
    const speed = page.getByRole("group", { name: "재생 속도" });
    const rect = (element: typeof player) => element.evaluate(el => el.getBoundingClientRect().toJSON());
    const video = await rect(player);
    const times = await rect(repeat);
    // 모바일 브라우저의 영상 도구가 차지하는 우측 하단 영역을 비운다.
    expect(times.right).toBeLessThanOrEqual(width - 100);
    expect((await rect(speed)).top).toBeGreaterThanOrEqual(video.bottom + 60);
    const buttons = await speed.getByRole("button").all();
    expect(buttons).toHaveLength(3);
    const boxes = await Promise.all(buttons.map(rect));
    expect(boxes[0].right).toBeLessThanOrEqual(boxes[1].left);
    expect(boxes[1].right).toBeLessThanOrEqual(boxes[2].left);
    const hint = await rect(page.getByRole("button", { name: "힌트", exact: true }));
    const answer = await rect(page.getByRole("button", { name: "정답 보기", exact: true }));
    expect(answer.top).toBeGreaterThanOrEqual(hint.bottom);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.evaluate(() => window.scrollTo(0, 150));
    expect((await rect(page.locator("header"))).bottom).toBeLessThanOrEqual((await rect(player)).top);
    await field.fill("tha");
    await expect(field).toHaveValue("tha");
    await expect(field.locator("..").getByText("th", { exact: true })).toBeVisible();
  });
}
