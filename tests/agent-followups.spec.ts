import { expect, test, type Page } from "@playwright/test";

test.skip(!process.env.TEST_DATABASE_URL, "The agent follow-up tests require a seeded test database.");

async function send(page: Page, message: string) {
  await page.getByLabel("Tin nhắn").fill(message);
  await page.getByRole("button", { name: "Gửi", exact: true }).click();
}

test("the storefront suggests affordable combos without preparing an order", async ({ page }) => {
  await page.goto("/shop/quan-ha");
  const launcher = page.getByRole("button", { name: "Mở trợ lý TwoChickens" });
  if (await launcher.count()) await launcher.click();
  await send(page, "Có 150 nghìn, gợi ý 2 ly ít ngọt với 1 món ăn nhẹ.");
  const log = page.getByRole("log");
  await expect(log).toContainText(/combo trong ngân sách/i);
  await expect(log).toContainText(/Bánh flan/i);
  await expect(log).toContainText(/\d[.\d]+\s?₫/);
  expect((await (await page.request.get("/api/shop/quan-ha/chat")).json()).order).toBeNull();
});
