import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { localDate, money, type Order, type Product, type Store } from "../src/lib/domain";

const menuPath = "/api/shop/quan-ha";
const owner = { email: "owner@quanha.local", password: "QuanHa-demo-owner!" };
const staff = { email: "staff@quanha.local", password: "QuanHa-demo-staff!" };

async function signIn(page: Page, account: typeof owner) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(account.email);
  await page.getByLabel("Mật khẩu").fill(account.password);
  await page.getByRole("button", { name: "Đăng nhập" }).click();
  await expect(page.getByRole("heading", { name: "Hộp đơn" })).toBeVisible();
}

test("lọc theo calo và cập nhật kcal theo mức đường, topping và giỏ", async ({ page }) => {
  await page.goto("/shop/quan-ha");
  const maxKcal = page.getByRole("spinbutton", { name: "Kcal tối đa mỗi phần mặc định" });
  await maxKcal.fill("140");
  await expect(page.getByRole("heading", { name: "Trà sữa trân châu", exact: true })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Trà đào", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Chọn Trà đào", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText(/135 kcal.*ước tính/)).toBeVisible();
  await dialog.getByText("Ít ngọt", { exact: true }).click();
  await expect(dialog.getByText(/115 kcal/)).toBeVisible();
  await dialog.locator(".choices label").filter({ hasText: "Thạch dừa" }).click();
  await expect(dialog.getByText(/145 kcal.*ước tính/)).toBeVisible();
  await dialog.getByRole("button", { name: /Thêm vào giỏ.*37.000/ }).click();
  await page.getByRole("button", { name: "Chọn Bánh flan", exact: true }).click();
  await dialog.getByRole("button", { name: /Thêm vào giỏ.*20.000/ }).click();
  await page.getByRole("link", { name: /Xem giỏ/ }).click();
  await expect(page.locator(".total-row")).toContainText("57.000");
  await expect(page.getByText(/Cả giỏ 280 kcal.*ước tính/)).toBeVisible();
});

test("topping chỉ xuất hiện trên đúng ly trong giỏ và phiếu pha chế", async ({ browser }, info) => {
  const baseURL = info.project.use.baseURL;
  const shopper = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const seller = await browser.newContext({ baseURL });
  try {
    const guest = await shopper.newPage();
    await guest.goto("/shop/quan-ha");
    const milkTea = guest.getByRole("button", { name: "Chọn Trà sữa trân châu", exact: true });
    const dialog = guest.getByRole("dialog");
    await milkTea.click();
    await dialog.getByText("Ít ngọt", { exact: true }).click();
    await dialog.getByRole("button", { name: /Thêm vào giỏ/ }).click();
    await milkTea.click();
    await dialog.getByText("Size L", { exact: false }).click();
    await dialog.getByText("Không đá", { exact: true }).click();
    await dialog.locator(".choices label").filter({ hasText: "Pudding" }).click();
    await dialog.getByRole("button", { name: /Thêm vào giỏ.*47.000/ }).click();
    await guest.getByRole("link", { name: /Xem giỏ/ }).click();
    await expect(guest.locator(".cart-line")).toHaveCount(2);
    await expect(guest.locator(".total-row")).toContainText("82.000");
    await expect(guest.locator(".cart-line").filter({ hasText: "Size L" })).toContainText("Thêm Pudding");
    await expect(guest.locator(".cart-line").filter({ hasText: "Size M" })).not.toContainText("Pudding");
    const alias = `Khách topping ${Date.now()}`;
    await guest.getByLabel("Tên nhận đồ").fill(alias);
    await guest.getByRole("button", { name: "Gửi đơn cho quán" }).click();
    await expect(guest).toHaveURL(/\/track\//);

    const counter = await seller.newPage();
    await signIn(counter, staff);
    await counter.getByRole("button", { name: new RegExp(alias) }).click();
    const lines = counter.locator(".queue-detail .order-lines li");
    await expect(lines).toHaveCount(2);
    await expect(lines.filter({ hasText: "Size L" })).toContainText("Thêm Pudding");
    await expect(lines.filter({ hasText: "Size M" })).not.toContainText("Pudding");
    await counter.goto("/products");
    const oolong = counter.getByRole("row", { name: /Trà sữa ô long/ });
    await oolong.getByText("Topping", { exact: true }).click();
    const pudding = oolong.getByRole("checkbox", { name: "Còn bán Pudding" });
    await expect(pudding).not.toBeChecked();
    await pudding.click();
    await expect(pudding).toBeChecked();
    await pudding.click();
    await expect(pudding).not.toBeChecked();
  } finally {
    await Promise.all([shopper.close(), seller.close()]);
  }
});

test("khách sửa giỏ trên điện thoại, nhân viên xử lý đơn và chủ quán đối soát", async ({ browser, playwright }, info) => {
  const baseURL = info.project.use.baseURL!;
  const shopper = await browser.newContext({ baseURL: info.project.use.baseURL, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const seller = await browser.newContext({ baseURL: info.project.use.baseURL, viewport: { width: 1365, height: 940 } });
  const manager = await playwright.request.newContext({ baseURL, extraHTTPHeaders: { Origin: baseURL } });
  const guest = await shopper.newPage();
  const counter = await seller.newPage();
  await guest.goto("/shop/quan-ha");
  await expect(guest.getByRole("heading", { name: /Đặt đồ uống/ })).toBeVisible();
  expect(await guest.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await expect(guest.getByRole("button", { name: "Chọn Trà vải", exact: true })).toBeDisabled();
  const search = guest.getByRole("searchbox", { name: "Tìm món" });
  await search.fill("tra dao");
  await expect(guest.getByRole("article")).toHaveCount(1);
  await expect(guest.getByRole("heading", { name: "Trà đào" })).toBeVisible();
  await search.clear();
  await guest.getByRole("button", { name: "Chọn Trà sữa trân châu", exact: true }).click();
  await guest.getByText("Ít ngọt", { exact: true }).click();
  await guest.getByRole("button", { name: "Tăng số lượng" }).click();
  await guest.getByRole("button", { name: /Thêm vào giỏ/ }).click();
  await guest.getByRole("button", { name: "Chọn Trà đào", exact: true }).click();
  await guest.getByRole("button", { name: /Thêm vào giỏ/ }).click();
  await guest.getByRole("link", { name: /Xem giỏ/ }).click();
  await expect(guest.locator(".total-row")).toContainText("102.000");
  const editMilkTea = guest.getByRole("button", { name: "Sửa Trà sữa trân châu" });
  await editMilkTea.click();
  await guest.getByRole("button", { name: "Giảm số lượng" }).click();
  await guest.getByRole("button", { name: /Cập nhật/ }).click();
  await expect(guest.locator(".total-row")).toContainText("67.000");
  await editMilkTea.click();
  await guest.getByRole("button", { name: "Tăng số lượng" }).click();
  await guest.getByRole("button", { name: /Cập nhật/ }).click();
  await expect(guest.locator(".total-row")).toContainText("102.000");
  const alias = `Khách thử ${Date.now()}`;
  await guest.getByLabel("Tên nhận đồ").fill(alias);
  await guest.getByRole("button", { name: "Gửi đơn cho quán" }).click();
  await expect(guest.locator(".status")).toHaveText("Chờ quán xác nhận");
  await guest.reload();
  await expect(guest.locator(".total-row")).toContainText("102.000");

  await counter.goto("/inbox");
  await expect(counter).toHaveURL(/\/login$/);
  await signIn(counter, staff);
  await expect(counter.getByRole("link", { name: "Cài đặt quán" })).toHaveCount(0);
  expect((await manager.post("/api/auth/login", { data: owner })).status()).toBe(200);
  const original = await manager.get(`/api/reports/daily?date=${localDate()}`);
  const before = await original.json();
  await counter.getByRole("button", { name: new RegExp(alias) }).click();
  await expect(counter.locator(".queue-detail .total-row")).toContainText("102.000");
  await counter.getByRole("button", { name: "Xác nhận đơn" }).click();
  await guest.bringToFront();
  await expect(guest.locator(".status")).toHaveText("Quán đã xác nhận");
  await counter.bringToFront();
  await counter.getByRole("button", { name: "Bắt đầu pha" }).click();
  await guest.bringToFront();
  await expect(guest.locator(".status")).toHaveText("Đang pha chế");
  await counter.bringToFront();
  await counter.getByRole("button", { name: "Sẵn sàng nhận" }).click();
  await guest.bringToFront();
  await expect(guest.locator(".status")).toHaveText("Có thể đến lấy", { timeout: 10000 });
  const id = guest.url().split("/").pop();
  const ready: Order = await (await counter.request.get(`/api/orders/${id}`)).json();
  await counter.getByRole("button", { name: "Đã thu tiền và giao đồ" }).click();
  await counter.getByRole("button", { name: "Xác nhận đã thu và giao" }).click();
  await expect(counter.locator(".queue-detail .status")).toHaveText("Đã giao · Đã thanh toán");
  await guest.bringToFront();
  await expect(guest.locator(".status")).toHaveText("Đã giao · Đã thanh toán", { timeout: 10000 });
  const duplicate = await counter.request.post(`/api/orders/${id}/transition`, {
    headers: { Origin: info.project.use.baseURL! }, data: { to: "COMPLETED", version: ready.version },
  });
  expect(duplicate.status()).toBe(200);
  const report = await (await manager.get(`/api/reports/daily?date=${localDate()}`)).json();
  expect(report).toMatchObject({ count: before.count + 1, revenue: before.revenue + 102000 });
  await counter.getByRole("link", { name: "Lịch sử đơn" }).click();
  await expect(counter.getByRole("row", { name: new RegExp(alias) })).toContainText("102.000");
  await shopper.close();
  await seller.close();
  await manager.dispose();
});

test("cập nhật giá, khóa tồn, quyền và thử lại thao tác", async ({ playwright }, info) => {
  const baseURL = info.project.use.baseURL!;
  async function session() { return playwright.request.newContext({ baseURL, extraHTTPHeaders: { Origin: baseURL } }); }
  const seller = await session(), employee = await session(), guestA = await session(), guestB = await session();
  const data = { sku: `E${Date.now()}`, name: "Đồ uống kiểm thử", price: 10000, category: "Nước ép", active: true, groups: [], image: "", description: "" };
  let id: string | undefined;
  const move = (order: Order, to: string, reason?: string, operator = seller) =>
    operator.post(`/api/orders/${order.id}/transition`, { data: { to, version: order.version, reason } });
  try {
    expect((await seller.post("/api/auth/login", { data: owner })).status()).toBe(200);
    expect((await employee.post("/api/auth/login", { data: staff })).status()).toBe(200);
    const product = await seller.post("/api/products", { data });
    expect(product.status()).toBe(201);
    id = (await product.json()).id as string;
    const stockPath = `/api/products/${id}/stock-adjustments`;
    const stockAdjustment = { delta: 1, reason: "Kiểm thử", requestKey: crypto.randomUUID() };
    expect((await employee.post(stockPath, { data: stockAdjustment })).status()).toBe(403);
    expect((await employee.patch(`/api/products/${id}`, { data: { ...data, price: 1 } })).status()).toBe(403);
    expect(await (await seller.post(stockPath, { data: stockAdjustment })).json()).toEqual({ stock: 1 });
    expect(await (await seller.post(stockPath, { data: stockAdjustment })).json()).toEqual({ stock: 1 });
    const items = [{ productId: id, quantity: 1, options: {} }];
    async function quote(context: APIRequestContext) {
      const response = await context.post(`${menuPath}/quote`, { data: items });
      expect(response.status()).toBe(200);
      return response.json() as Promise<{ quote: string; total: number }>;
    }
    const firstQuote = await quote(guestA);
    expect((await seller.patch(`/api/products/${id}`, { data: { ...data, price: 12000 } })).status()).toBe(200);
    const draft = { items, quote: firstQuote.quote, requestKey: crypto.randomUUID(), customerName: "Khách A" };
    const changed = await guestA.post(`${menuPath}/orders`, { data: draft });
    expect(changed.status()).toBe(409);
    expect((await changed.json()).detail.total).toBe(12000);
    draft.quote = (await quote(guestA)).quote;
    const registrations = await Promise.all([1, 2].map(() => guestA.post(`${menuPath}/orders`, { data: draft })));
    expect(registrations.map(response => response.status())).toEqual([201, 201]);
    const [a, duplicate] = await Promise.all(registrations.map(response => response.json() as Promise<Order>));
    expect(a.id).toBe(duplicate.id);
    const other = await quote(guestB);
    expect((await guestB.get(`${menuPath}/orders/${a.id}`)).status()).toBe(404);
    const bResponse = await guestB.post(`${menuPath}/orders`, { data: { ...draft, quote: other.quote, requestKey: crypto.randomUUID(), customerName: "Khách B" } });
    expect(bResponse.status()).toBe(201);
    const b: Order = await bResponse.json();
    expect((await seller.patch(`/api/products/${id}`, { data: { ...data, price: 14500 } })).status()).toBe(200);
    const alreadyPlaced: Order = await (await guestA.get(`${menuPath}/orders/${a.id}`)).json().then(result => result.order);
    expect(alreadyPlaced.total).toBe(12000);
    const responses = await Promise.all([move(a, "CONFIRMED"), move(b, "CONFIRMED", undefined, employee)]);
    expect(responses.map(response => response.status()).sort()).toEqual([200, 409]);
    const winner: Order = await responses.find(response => response.ok())!.json();
    expect(winner.total).toBe(12000);
    const loser = winner.id === a.id ? b : a;
    const cancelled = await move(winner, "CANCELLED", "Hủy trước khi pha");
    expect(cancelled.status()).toBe(200);
    expect((await move(winner, "CANCELLED", "Hủy trước khi pha")).status()).toBe(200);
    const confirmed = await move(loser, "CONFIRMED");
    expect(confirmed.status()).toBe(200);
    const preparing = await move(await confirmed.json(), "PREPARING");
    const afterPrep = await move(await preparing.json(), "CANCELLED", "Đã pha nhưng khách không nhận");
    expect(afterPrep.status()).toBe(200);
    const stock: Product[] = await (await seller.get("/api/products")).json();
    expect(stock.find(item => item.id === id)?.stock).toBe(0);
    const config = await (await seller.get("/api/store/settings")).json();
    try {
      expect((await seller.patch("/api/store/settings", { data: { ...config, accepting: false } })).status()).toBe(200);
      const paused = await guestA.post(`${menuPath}/orders`, { data: { ...draft, requestKey: crypto.randomUUID() } });
      expect(paused.status()).toBe(409);
      expect((await paused.json()).message).toContain("tạm dừng");
    } finally { await seller.patch("/api/store/settings", { data: config }); }
  } finally {
    if (id) await seller.patch(`/api/products/${id}`, { data: { ...data, active: false } });
    await Promise.all([seller, employee, guestA, guestB].map(context => context.dispose()));
  }
});

test("chủ quán chỉnh menu, tạm dừng nhận đơn và hủy đơn trước khi pha trên giao diện", async ({ browser }, info) => {
  const baseURL = info.project.use.baseURL!;
  const seller = await browser.newContext({ baseURL, viewport: { width: 1365, height: 940 } });
  const shopper = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const counter = await seller.newPage();
  const guest = await shopper.newPage();
  const sku = `UI${Date.now()}`;
  const alias = `Khách hủy ${Date.now()}`;
  await signIn(counter, owner);
  const original: Store = await (await counter.request.get("/api/store/settings")).json();
  try {
    const summary = await (await counter.request.get(`/api/reports/daily?date=${localDate()}`)).json();
    await counter.getByRole("link", { name: "Lịch sử đơn" }).click();
    await expect(counter.locator(".report-cards")).toContainText(money(summary.revenue));
    await counter.getByRole("link", { name: "Sản phẩm" }).click();
    await counter.getByRole("button", { name: "Thêm món" }).click();
    await counter.getByLabel("Mã SKU").fill(sku);
    await counter.getByLabel("Tên món").fill("Trà thử giao diện");
    await counter.getByLabel("Giá (₫)", { exact: true }).fill("50000");
    await counter.getByRole("button", { name: "Lưu món" }).click();
    const row = counter.getByRole("row").filter({ hasText: sku });
    await expect(row).toContainText("50.000");
    await row.getByRole("button", { name: "Chỉnh tồn" }).click();
    await counter.getByLabel("Số ly thay đổi").fill("2");
    await counter.getByLabel("Lý do", { exact: true }).fill("Nhập tồn kiểm thử");
    await counter.getByRole("button", { name: "Lưu điều chỉnh" }).click();
    await expect(row).toContainText("2 ly");
    await row.getByRole("button", { name: "Sửa", exact: true }).click();
    await counter.getByLabel("Hiện món trong thực đơn").uncheck();
    await counter.getByRole("button", { name: "Lưu món" }).click();
    await expect(row).toContainText("Đang ẩn");

    await guest.goto("/shop/quan-ha");
    await expect(guest.getByRole("heading", { name: "Trà thử giao diện" })).toHaveCount(0);
    await guest.getByRole("button", { name: "Chọn Trà đào", exact: true }).click();
    await guest.getByRole("button", { name: /Thêm vào giỏ/ }).click();
    await guest.getByRole("link", { name: /Xem giỏ/ }).click();
    await expect(guest.locator(".total-row")).toContainText("32.000");

    await counter.getByRole("link", { name: "Cài đặt quán" }).click();
    const accepting = counter.getByRole("checkbox", { name: "Nhận đơn mới" });
    const save = counter.getByRole("button", { name: "Lưu cài đặt" });
    await accepting.uncheck();
    await save.click();
    await expect(counter.getByRole("status")).toContainText("Đã lưu");
    await guest.getByLabel("Tên nhận đồ").fill(alias);
    await guest.getByRole("button", { name: "Gửi đơn cho quán" }).click();
    const checkoutAlert = guest.getByRole("main").getByRole("alert");
    await expect(checkoutAlert).toContainText("tạm dừng nhận đơn");
    await guest.reload();
    await expect(checkoutAlert).toContainText("tạm dừng nhận đơn");
    await expect(guest.locator(".cart-line")).toContainText("Trà đào");
    await expect(guest.getByRole("button", { name: "Gửi đơn cho quán" })).toBeDisabled();

    await accepting.check();
    await save.click();
    await expect(counter.getByRole("status")).toContainText("Đã lưu");
    await guest.getByRole("button", { name: "Kiểm tra lại" }).click();
    await guest.getByLabel("Tên nhận đồ").fill(alias);
    await guest.getByRole("button", { name: "Gửi đơn cho quán" }).click();
    await expect(guest.locator(".status")).toHaveText("Chờ quán xác nhận");
    const getPeachStock = async () => {
      const menu: { products: Product[] } = await (await guest.request.get(`${menuPath}/menu`)).json();
      return menu.products.find(product => product.sku === "TC01")!.stock;
    };
    const stockBefore = await getPeachStock();
    await counter.getByRole("link", { name: "Hộp đơn" }).click();
    await counter.getByRole("button", { name: new RegExp(alias) }).click();
    await counter.getByRole("button", { name: "Xác nhận đơn" }).click();
    await expect(counter.getByRole("button", { name: "Bắt đầu pha" })).toBeVisible();
    expect(await getPeachStock()).toBe(stockBefore - 1);
    await counter.getByRole("button", { name: "Hủy đơn", exact: true }).click();
    const cancellation = "Khách yêu cầu hủy trước khi pha.";
    await counter.getByLabel("Nội dung gửi khách").fill(cancellation);
    await counter.getByRole("button", { name: "Xác nhận hủy đơn" }).click();
    await expect(counter.locator(".queue-detail .status")).toHaveText("Đơn đã hủy");
    await guest.bringToFront();
    await expect(guest.locator(".status")).toHaveText("Đơn đã hủy");
    await expect(guest.getByText(cancellation, { exact: true })).toBeVisible();
    expect(await getPeachStock()).toBe(stockBefore);
  } finally {
    await counter.request.patch("/api/store/settings", { headers: { Origin: baseURL }, data: original });
    await Promise.all([seller.close(), shopper.close()]);
  }
});

test("chủ quán khai báo công thức và calo tự cập nhật khi đổi nguyên liệu", async ({ page }) => {
  const stamp = Date.now();
  const sku = `RC${stamp}`;
  const code = `sua-${stamp}`;
  await signIn(page, owner);
  await page.getByRole("link", { name: "Sản phẩm" }).click();
  await page.getByText(/Nguyên liệu và calo/).click();
  await page.getByLabel("Tên", { exact: true }).fill("Sữa thử công thức");
  await page.getByLabel("Mã", { exact: true }).fill(code);
  await page.getByLabel("Kcal mỗi 100 g/ml").fill("60");
  await page.getByRole("button", { name: "Lưu nguyên liệu" }).click();
  await expect(page.getByRole("row").filter({ hasText: code })).toContainText("60");

  await page.getByRole("button", { name: "Thêm món" }).click();
  await page.getByLabel("Mã SKU").fill(sku);
  await page.getByLabel("Tên món").fill("Món thử công thức");
  await page.getByLabel("Giá (₫)", { exact: true }).fill("30000");
  await page.getByLabel("Hiện món trong thực đơn").uncheck();
  await page.getByRole("button", { name: "Thêm nguyên liệu vào công thức" }).click();
  await page.getByRole("combobox", { name: "Nguyên liệu", exact: true }).selectOption(code);
  await page.getByLabel("Gram · Mỗi phần").fill("250");
  await expect(page.getByText("Mỗi phần: 150 kcal")).toBeVisible();
  await page.getByRole("button", { name: "Lưu món" }).click();
  await expect(page.getByRole("row").filter({ hasText: sku })).toContainText("Đang ẩn");
  const kcal = async () => {
    const items: Product[] = await (await page.request.get("/api/products")).json();
    return items.find(item => item.sku === sku)?.nutrition?.profiles.map(profile => profile.kcal);
  };
  expect(await kcal()).toEqual([150]);

  await page.getByRole("row").filter({ hasText: code }).getByRole("button", { name: "Sửa" }).click();
  await page.getByLabel("Kcal mỗi 100 g/ml").fill("100");
  await page.getByRole("button", { name: "Lưu nguyên liệu" }).click();
  await expect(page.getByRole("row").filter({ hasText: code })).toContainText("100");
  expect(await kcal()).toEqual([250]);
});
