import { expect, test } from "@playwright/test";

test("khách đăng ký, đặt món, đổi thiết bị vẫn thấy món hay gọi và đăng xuất", async ({ browser }, info) => {
  const baseURL = info.project.use.baseURL;
  const email = `khach-${Date.now()}@example.com`, password = "mat-khau-dai-du";
  const phone = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const laptop = await browser.newContext({ baseURL });
  try {
    const page = await phone.newPage();
    await page.goto("/account");
    await page.getByRole("button", { name: "Chưa có tài khoản? Đăng ký" }).click();
    await page.getByLabel("Tên của bạn").fill("Lan");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel(/Mật khẩu/).fill("ngan");
    await page.getByRole("button", { name: "Tạo tài khoản" }).click();
    await expect(page.getByRole("heading", { name: "Đăng ký" })).toBeVisible();
    await page.getByLabel(/Mật khẩu/).fill(password);
    await page.getByRole("button", { name: "Tạo tài khoản" }).click();
    await expect(page.getByRole("heading", { name: "Xin chào, Lan" })).toBeVisible();
    await expect(page.getByText("Sau đơn đầu tiên")).toBeVisible();

    await page.goto("/shop/quan-ha");
    await page.getByRole("button", { name: "Chọn Trà sữa trân châu", exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: /Thêm vào giỏ/ }).click();
    await page.getByRole("link", { name: /Xem giỏ/ }).click();
    await expect(page.getByLabel("Tên nhận đồ")).toHaveValue("Lan");
    await page.getByRole("button", { name: "Gửi đơn cho quán" }).click();
    await expect(page).toHaveURL(/\/track\//);

    await page.goto("/account");
    await expect(page.locator(".account-usuals li")).toContainText(["Trà sữa trân châu"]);

    const history = await page.request.post("/api/shop/quan-ha/chat", { headers: { Origin: baseURL! }, data: { message: "Đơn cũ của em có gì?" } });
    expect(await history.text()).toContain("Trà sữa trân châu");

    const chat = await page.request.post("/api/shop/quan-ha/chat", { headers: { Origin: baseURL! }, data: { message: "Nhớ giúp em không uống đồ có sữa" } });
    expect(await chat.text()).toContain("Em đã ghi nhớ: không uống đồ có sữa");
    await page.reload();
    const memory = page.locator(".account-usuals li").filter({ hasText: "không uống đồ có sữa" });
    await expect(memory).toBeVisible();
    await memory.getByRole("button", { name: "Xóa" }).click();
    await expect(memory).toHaveCount(0);
    await expect(page.getByText("Khi bạn dặn trợ lý")).toBeVisible();

    const other = await laptop.newPage();
    await other.goto("/account");
    await other.getByLabel("Email").fill(email);
    await other.getByLabel(/Mật khẩu/).fill("sai-mat-khau");
    await other.getByRole("button", { name: "Đăng nhập" }).click();
    await expect(other.locator(".alert")).toContainText("Email hoặc mật khẩu chưa đúng");
    await other.getByLabel(/Mật khẩu/).fill(password);
    await other.getByRole("button", { name: "Đăng nhập" }).click();
    await expect(other.getByRole("heading", { name: "Xin chào, Lan" })).toBeVisible();
    await expect(other.locator(".account-usuals li")).toContainText(["Trà sữa trân châu"]);
    await other.getByRole("button", { name: "Đăng xuất" }).click();
    await expect(other.getByRole("heading", { name: "Đăng nhập" })).toBeVisible();
    await other.reload();
    await expect(other.getByRole("heading", { name: "Đăng nhập" })).toBeVisible();
  } finally { await Promise.all([phone.close(), laptop.close()]); }
});
