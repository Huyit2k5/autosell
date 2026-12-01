import { randomBytes } from "node:crypto";
import { and, eq, ne } from "drizzle-orm";
import { tokenHash } from "../auth";
import { db } from "../db";
import { verifyDraftQuote } from "../drafts";
import { AppError } from "../errors";
import { hydrateOrders, moveStock, recordOrderStatus } from "../orders";
import { approvalNonces, orders } from "../schema";
import { mockPayments } from "./adapter";
import { startPayment } from "./service";

type SellerActor = { id: string; storeId: string };
const versionError = () => new AppError(409, "Đơn vừa thay đổi. Vui lòng xem lại trước khi duyệt.");

export async function issueApprovalNonce(seller: SellerActor, orderId: string, version: number) {
  const nonce = randomBytes(32).toString("base64url");
  const expires = new Date(Date.now() + 5 * 60 * 1000);
  await db.transaction(async tx => {
    const [order] = await tx.select().from(orders).where(and(eq(orders.id, orderId), eq(orders.storeId, seller.storeId),
      ne(orders.status, "CUSTOMER_DRAFT"))).for("share");
    if (!order) throw new AppError(404, "Không tìm thấy đơn.");
    if (order.source === "MENU" || order.status !== "PENDING_CONFIRMATION" || order.version !== version) throw versionError();
    const values = { hash: tokenHash(nonce), version, expires, consumedAt: null };
    await tx.insert(approvalNonces).values({ ...values, orderId, userId: seller.id }).onConflictDoUpdate({
      target: [approvalNonces.orderId, approvalNonces.userId], set: values,
    });
  });
  return { approval_nonce: nonce, expected_order_version: version, expires: expires.toISOString() };
}

export async function confirmDraft(seller: SellerActor, orderId: string, version: number, nonce: string) {
  return db.transaction(async tx => {
    const [order] = await tx.select().from(orders).where(and(eq(orders.id, orderId), eq(orders.storeId, seller.storeId),
      ne(orders.status, "CUSTOMER_DRAFT"))).for("update");
    if (!order) throw new AppError(404, "Không tìm thấy đơn.");
    const hash = tokenHash(nonce);
    const [approval] = await tx.select().from(approvalNonces).where(and(
      eq(approvalNonces.hash, hash), eq(approvalNonces.orderId, order.id), eq(approvalNonces.userId, seller.id),
    )).for("update");
    if (!approval || approval.consumedAt || approval.expires <= new Date()) throw new AppError(409, "Mã duyệt đã dùng, hết hạn hoặc không hợp lệ.");
    if (order.source === "MENU" || order.status !== "PENDING_CONFIRMATION" || order.version !== version || approval.version !== version) throw versionError();
    const provider = mockPayments().provider;

    await verifyDraftQuote(tx, order, "Giá hoặc tùy chọn đã đổi. Hãy cập nhật lại đơn nháp trước khi duyệt.");
    await moveStock(tx, order.storeId, seller.id, order.id, true);
    await tx.update(approvalNonces).set({ consumedAt: new Date() }).where(eq(approvalNonces.hash, hash));
    const confirmed = await recordOrderStatus(tx, order, "CONFIRMED", seller.id);
    const payment = await startPayment(tx, confirmed, seller.id, provider);
    return (await hydrateOrders([payment.order], tx))[0];
  });
}
