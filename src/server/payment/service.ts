import { and, eq, or } from "drizzle-orm";
import { db, type Transaction } from "../db";
import { AppError } from "../errors";
import { orders, payments } from "../schema";
import { recordOrderStatus } from "../orders";
import { mockPayments } from "./adapter";

type OrderRow = typeof orders.$inferSelect;
type PaymentActor = { guestHash?: string; storeId?: string };

export async function startPayment(tx: Transaction, order: OrderRow, actorId: string, provider: string) {
  if (order.source === "MENU" || !["CONFIRMED", "PAYMENT_FAILED"].includes(order.status)) {
    throw new AppError(409, "Đơn chưa đủ điều kiện tạo yêu cầu thanh toán.");
  }
  const [payment] = await tx.insert(payments).values({
    orderId: order.id, actorId, amount: order.total, provider, method: "QR", status: "PENDING", paidAt: null,
  }).returning();
  const updated = await recordOrderStatus(tx, order, "PAYMENT_PENDING", actorId);
  return { payment, order: updated };
}

export async function retryPayment(storeId: string, actorId: string, orderId: string, version: number) {
  const adapter = mockPayments();
  return db.transaction(async tx => {
    const [order] = await tx.select().from(orders).where(and(eq(orders.id, orderId), eq(orders.storeId, storeId))).for("update");
    if (!order) throw new AppError(404, "Không tìm thấy đơn.");
    if (order.status === "PAYMENT_PENDING" && order.version === version + 1) {
      const [active] = await tx.select().from(payments).where(and(eq(payments.orderId, order.id), eq(payments.status, "PENDING")));
      if (active?.actorId === actorId) return { id: active.id, status: active.status };
    }
    if (order.version !== version || order.status !== "PAYMENT_FAILED") throw new AppError(409, "Đơn đã được cập nhật. Vui lòng tải lại.");
    const { payment } = await startPayment(tx, order, actorId, adapter.provider);
    return { id: payment.id, status: payment.status };
  });
}

async function authorizedPayment(id: string, actor: PaymentActor) {
  if (!actor.guestHash && !actor.storeId) throw new AppError(404, "Không tìm thấy yêu cầu thanh toán.");
  const [record] = await db.select({ payment: payments, orderCode: orders.code, orderStatus: orders.status })
    .from(payments).innerJoin(orders, eq(payments.orderId, orders.id)).where(and(eq(payments.id, id), eq(payments.provider, "MOCK"), or(
      actor.guestHash ? eq(orders.guestHash, actor.guestHash) : undefined,
      actor.storeId ? eq(orders.storeId, actor.storeId) : undefined,
    )));
  if (!record) throw new AppError(404, "Không tìm thấy yêu cầu thanh toán.");
  return record;
}

export async function paymentDetails(id: string, actor: PaymentActor, origin: string) {
  const { payment, orderCode, orderStatus } = await authorizedPayment(id, actor);
  const pending = payment.status === "PENDING" && orderStatus === "PAYMENT_PENDING";
  const canSimulate = pending && process.env.PAYMENT_MODE === "mock";
  const presentation = canSimulate ? await mockPayments().present(payment, origin) : undefined;
  return { id, orderCode, orderStatus, status: payment.status, amount: payment.amount, canSimulate, ...presentation };
}
