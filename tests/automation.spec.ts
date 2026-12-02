import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";

const owner = { email: "owner@quanha.local", password: "QuanHa-demo-owner!" };

// The suite signs in as the owner more often than the per-email login limit allows in ten minutes, so this spec leaves the counters clean.
async function resetLoginLimits() {
  if (!process.env.TEST_DATABASE_URL) return;
  const pool = new Pool({ connectionString: process.env.TEST_DATABASE_URL });
  await pool.query("delete from rate_limits");
  await pool.end();
}

// Leaves the flan nearly out so the owner's suggestion list has something to offer; returns the stock to put back.
async function flanStock(stock?: number) {
  if (!process.env.TEST_DATABASE_URL) return null;
  const pool = new Pool({ connectionString: process.env.TEST_DATABASE_URL });
  const where = "product_id = (select id from products where sku = 'BK02')";
  const { rows } = await pool.query(`select stock from inventory where ${where}`);
  if (stock !== undefined) await pool.query(`update inventory set stock = $1 where ${where}`, [stock]);
  await pool.end();
  return rows[0].stock as number;
}

async function orderMilkTea(page: Page) {
  await page.goto("/shop/quan-ha");
  await page.getByRole("button", { name: "Chọn Trà sữa trân châu", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: /Thêm vào giỏ/ }).click();
  await page.getByRole("link", { name: /Xem giỏ/ }).click();
  await expect(page.getByLabel("Tên nhận đồ")).toHaveValue("Vy"); // Filled from the account; typing over it races the fill.
  await page.getByRole("button", { name: "Gửi đơn cho quán" }).click();
  await expect(page).toHaveURL(/\/track\//);
}

test("chủ quán bật tự xác nhận, thấy bản tin đầu ngày; khách quen được xác nhận ngay và đặt lại một chạm", async ({ browser }, info) => {
  const baseURL = info.project.use.baseURL!;
  await resetLoginLimits();
  const flan = await flanStock(2);
  const counter = await browser.newContext({ baseURL });
  const shopper = await browser.newContext({ baseURL });
  try {
    const seller = await counter.newPage();
    await seller.goto("/login");
    await seller.getByLabel("Email").fill(owner.email);
    await seller.getByLabel("Mật khẩu").fill(owner.password);
    await seller.getByRole("button", { name: "Đăng nhập" }).click();
    await expect(seller.getByRole("heading", { name: "Hộp đơn" })).toBeVisible();
    await expect(seller.getByRole("region", { name: "Bản tin hôm nay" })).toContainText("Bản tin thử nghiệm từ trợ lý");
    const suggestions = seller.getByRole("region", { name: "Gợi ý cho chủ quán" });
    if (flan !== null) {
      const item = suggestions.getByRole("listitem").filter({ hasText: "Bánh flan" });
      await expect(item).toContainText("Nên nhập thêm Bánh flan");
      await item.getByRole("button", { name: "Nhập thêm 10 ly" }).click();
      await expect(item).toHaveCount(0);
    } else await expect(suggestions).toBeVisible();

    await seller.goto("/settings/store");
    await seller.getByLabel(/Tự xác nhận đơn nhỏ/).fill("100000");
    await seller.getByRole("button", { name: "Lưu cài đặt" }).click();
    await expect(seller.getByText("Đã lưu thông tin cửa hàng.")).toBeVisible();

    try {
      const page = await shopper.newPage();
      await page.goto("/account");
      await page.getByRole("button", { name: "Chưa có tài khoản? Đăng ký" }).click();
      await page.getByLabel("Tên của bạn").fill("Vy");
      await page.getByLabel("Email").fill(`vy-${Date.now()}@example.com`);
      await page.getByLabel(/Mật khẩu/).fill("mat-khau-dai-du");
      await page.getByRole("button", { name: "Tạo tài khoản" }).click();
      await expect(page.getByRole("heading", { name: "Xin chào, Vy" })).toBeVisible();

      await orderMilkTea(page);
      await expect(page.locator(".status").first()).toHaveText("Chờ quán xác nhận"); // First order: staff decide.
      type Row = { id: string; version: number; customerName: string; status: string };
      const inbox = async () => {
        const response = await seller.request.get("/api/inbox");
        return response.ok() ? await response.json() as Row[] : [];
      };
      await expect.poll(async () => (await inbox()).map(order => `${order.customerName}:${order.status}`)).toContain("Vy:PENDING_CONFIRMATION");
      const first = (await inbox()).find(order => order.customerName === "Vy")!;
      let version = first.version;
      for (const to of ["CONFIRMED", "PREPARING", "READY", "COMPLETED"]) {
        const done = await (await seller.request.post(`/api/orders/${first.id}/transition`, { headers: { Origin: baseURL }, data: { to, version } })).json() as { version: number };
        version = done.version;
      }

      await orderMilkTea(page);
      await expect(page.locator(".status").first()).toHaveText("Quán đã xác nhận");

      await page.goto("/shop/quan-ha");
      const usual = page.getByRole("region", { name: "Như thường lệ" });
      await expect(usual).toContainText("Trà sữa trân châu");
      await usual.getByRole("button", { name: "Thêm vào giỏ" }).click();
      await page.goto("/cart");
      await expect(page.locator(".cart-line")).toHaveCount(1);
      await expect(page.locator(".cart-line")).toContainText("Trà sữa trân châu");
    } finally {
      await seller.goto("/settings/store");
      await seller.getByLabel(/Tự xác nhận đơn nhỏ/).fill("");
      await seller.getByRole("button", { name: "Lưu cài đặt" }).click();
      await expect(seller.getByText("Đã lưu thông tin cửa hàng.")).toBeVisible();
    }
  } finally { await Promise.all([counter.close(), shopper.close(), resetLoginLimits(), flan === null ? null : flanStock(flan)]); }
});
