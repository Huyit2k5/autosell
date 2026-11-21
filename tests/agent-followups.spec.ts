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

test("the seller can resolve a duplicate name and ask for a sales date range", async ({ page, baseURL }) => {
  const response = await page.request.post("/api/auth/login", { headers: { Origin: baseURL! },
    data: { email: "owner@quanha.local", password: "QuanHa-demo-owner!" } });
  expect(response.ok()).toBe(true);
  await page.goto("/assistant");
  await send(page, "Cho xem đơn của Lan.");
  const log = page.getByRole("log");
  await expect(log).toContainText(/Nguyễn Thu Lan.*Trần Ngọc Lan/);
  const actions = page.getByRole("complementary", { name: "Agent Actions" });
  await expect(actions).toContainText("Tra khách và lịch sử mua");
  await send(page, "Cho xem lịch sử mua của Nguyễn Thu Lan.");
  await expect(log).toContainText(/Nguyễn Thu Lan có \d+ lần mua/);
  await send(page, "Doanh thu từ 2020-01-01 đến 2020-01-31 là bao nhiêu?");
  await expect(log).toContainText(/Từ 2020-01-01 đến 2020-01-31 có 0 đơn đã thanh toán/);
  await expect(actions).toContainText("Đọc báo cáo");
});
