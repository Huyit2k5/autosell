import { randomBytes } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { and, asc, eq } from "drizzle-orm";
import { cartItemFromOrder } from "../../lib/domain";
import { tokenHash } from "../auth";
import { db } from "../db";
import { AppError } from "../errors";
import { hydrateOrders, lockCartProducts, moveStock, priceStoreCart, recordOrderStatus } from "../orders";
import { quantities } from "../pricing";
import { approvalNonces, orderItems, orders, stores } from "../schema";
import { mockPayments } from "./adapter";
import { startPayment } from "./service";

type SellerActor = { id: string; storeId: string };
const versionError = () => new AppError(409, "Đơn vừa thay đổi. Vui lòng xem lại trước khi duyệt.");

export async function issueApprovalNonce(seller: SellerActor, orderId: string, version: number) {
  const nonce = randomBytes(32).toString("base64url");
  const expires = new Date(Date.now() + 5 * 60 * 1000);
  await db.transaction(async tx => {
    const [order] = await tx.select().from(orders).where(and(eq(orders.id, orderId), eq(orders.storeId, seller.storeId))).for("share");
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
    const [order] = await tx.select().from(orders).where(and(eq(orders.id, orderId), eq(orders.storeId, seller.storeId))).for("update");
    if (!order) throw new AppError(404, "Không tìm thấy đơn.");
    const hash = tokenHash(nonce);
    const [approval] = await tx.select().from(approvalNonces).where(and(
      eq(approvalNonces.hash, hash), eq(approvalNonces.orderId, order.id), eq(approvalNonces.userId, seller.id),
    )).for("update");
    if (!approval || approval.consumedAt || approval.expires <= new Date()) throw new AppError(409, "Mã duyệt đã dùng, hết hạn hoặc không hợp lệ.");
    if (order.source === "MENU" || order.status !== "PENDING_CONFIRMATION" || order.version !== version || approval.version !== version) throw versionError();
    const provider = mockPayments().provider;

    const [store] = await tx.select().from(stores).where(eq(stores.id, seller.storeId)).for("share");
    if (!store.accepting) throw new AppError(409, "Quán đang tạm dừng nhận đơn.");
    const items = await tx.select().from(orderItems).where(eq(orderItems.orderId, order.id)).orderBy(asc(orderItems.position));
    if (!items.length) throw new AppError(409, "Đơn không có món để xác nhận.");
    const cart = items.map(cartItemFromOrder);
    await lockCartProducts(tx, store.id, [...quantities(cart).keys()]);
    const quote = await priceStoreCart(store, cart, { promotionCode: order.promotionCode, customerId: order.customerId, lockPromotion: true }, tx).catch(error => {
      if (error instanceof AppError && error.status === 422) throw new AppError(409, error.message);
      throw error;
    });
    if (quote.warnings.length) throw new AppError(409, quote.warnings[0]);
    if (quote.total !== order.total || quote.subtotal !== order.subtotal || quote.discount !== order.discount || quote.items.some((item, index) =>
      item.unitPrice !== items[index].unitPrice || item.name !== items[index].name || item.labels.join("\0") !== items[index].labels.join("\0") ||
      !isDeepStrictEqual(item.toppingDetails ?? [], items[index].toppingDetails)
    )) throw new AppError(409, "Giá hoặc tùy chọn đã đổi. Hãy cập nhật lại đơn nháp trước khi duyệt.");

    await moveStock(tx, store.id, seller.id, order.id, true);
    await tx.update(approvalNonces).set({ consumedAt: new Date() }).where(eq(approvalNonces.hash, hash));
    const confirmed = await recordOrderStatus(tx, order, "CONFIRMED", seller.id);
    const payment = await startPayment(tx, confirmed, seller.id, provider);
    return (await hydrateOrders([payment.order], tx))[0];
  });
}
