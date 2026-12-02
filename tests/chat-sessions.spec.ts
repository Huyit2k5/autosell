import { expect, test, type Page } from "@playwright/test";

test.skip(!process.env.TEST_DATABASE_URL, "The chat session tests require a seeded test database.");

async function send(page: Page, message: string) {
  await page.getByLabel("Tin nhắn").fill(message);
  await page.getByRole("button", { name: "Gửi", exact: true }).click();
}

type Row = { id: string; name: string; stock: number };

test("chủ quán chỉnh tồn kho và thêm món qua trợ lý, chỉ khi bấm Xác nhận, rồi chuyển giữa các phiên chat", async ({ page, baseURL }) => {
  const headers = { Origin: baseURL! };
  expect((await page.request.post("/api/auth/login", { headers, data: { email: "owner@quanha.local", password: "QuanHa-demo-owner!" } })).ok()).toBe(true);
  const menu = async () => await (await page.request.get("/api/products")).json() as Row[];
  const flan = async () => (await menu()).find(row => row.name === "Bánh flan")!;
  const before = (await flan()).stock;

  const loaded = page.waitForResponse(response => response.url().endsWith("/api/assistant/chat") && response.request().method() === "GET");
  await page.goto("/assistant");
  // Earlier specs may already have left the owner a conversation; the first message here must open its own session.
  if ((await (await loaded).json() as { messages: unknown[] }).messages.length) await page.getByRole("button", { name: "Phiên mới" }).click();
  await send(page, "Nhập thêm 10 ly bánh flan.");
  const log = page.getByRole("log");
  const card = log.getByRole("region", { name: "Đề xuất của trợ lý" });
  await expect(card).toContainText(`tồn ${before} → ${before + 10} ly`);
  expect((await flan()).stock).toBe(before);
  await card.getByRole("button", { name: "Xác nhận" }).click();
  await expect(card).toContainText("Đã cập nhật tồn kho.");
  expect((await flan()).stock).toBe(before + 10);
  await page.request.post(`/api/products/${(await flan()).id}/stock-adjustments`, { headers,
    data: { delta: -10, reason: "Trả lại tồn sau bài kiểm thử", requestKey: crypto.randomUUID() } });

  await page.getByRole("button", { name: "Phiên mới" }).click();
  await expect(log.getByRole("region", { name: "Đề xuất của trợ lý" })).toHaveCount(0);
  await send(page, "Thêm món mới: Trà ổi hồng 35.000 đồng, nhóm trà trái cây.");
  const product = log.getByRole("region", { name: "Đề xuất của trợ lý" });
  await expect(product).toContainText("Thêm món Trà ổi hồng");
  await product.getByRole("button", { name: "Bỏ qua" }).click();
  await expect(product).toContainText("Đã bỏ qua");
  expect((await menu()).some(row => row.name === "Trà ổi hồng")).toBe(false);

  await page.getByRole("button", { name: "Chọn phiên cũ" }).click();
  const sessions = page.getByRole("list", { name: "Các phiên chat gần đây" });
  await sessions.getByRole("button", { name: /Nhập thêm 10 ly bánh flan/ }).click();
  await expect(log).toContainText("Nhập thêm 10 ly bánh flan.");
  await expect(log).not.toContainText("Trà ổi hồng");
});

test("khách có thể mở phiên mới và quay lại phiên cũ ngay trong widget", async ({ page }) => {
  await page.goto("/shop/quan-ha");
  const launcher = page.getByRole("button", { name: "Mở trợ lý TwoChickens" });
  if (await launcher.count()) await launcher.click();
  await send(page, "Trà đào còn hàng không?");
  const log = page.getByRole("log");
  await expect(log).toContainText("Trà đào còn hàng không?");
  await expect(page.getByRole("status")).toHaveCount(0);

  await page.getByRole("button", { name: "Phiên mới" }).click();
  await expect(log).not.toContainText("Trà đào còn hàng không?");
  await send(page, "Giờ mở cửa của quán là mấy giờ?");
  await expect(log).toContainText("Giờ mở cửa của quán");
  await expect(page.getByRole("status")).toHaveCount(0);

  await page.getByRole("button", { name: "Chọn phiên cũ" }).click();
  const sessions = page.getByRole("list", { name: "Các phiên chat gần đây" });
  await sessions.getByRole("button", { name: /Trà đào còn hàng không/ }).click();
  await expect(log).toContainText("Trà đào còn hàng không?");
  await expect(log).not.toContainText("Giờ mở cửa của quán");
});
