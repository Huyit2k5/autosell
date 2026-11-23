import { randomBytes } from "node:crypto";
import { and, asc, desc, eq } from "drizzle-orm";
import { cartItemFromOrder, type CartItem } from "../lib/domain";
import { tokenHash } from "./auth";
import { customerForOrder } from "./customers";
import { db } from "./db";
import { AppError } from "./errors";
import { hydrateOrders, lockCartProducts, packOrder, priceStoreCart, saveOrderLines } from "./orders";
import { quantities } from "./pricing";
import { conversations, orderEvents, orderItems, orders, stores } from "./schema";

export type ChatActor = { storeId: string; slug: string } & (
  { kind: "CUSTOMER"; guestHash: string } | { kind: "SELLER"; sellerId: string; role: "OWNER" | "STAFF" }
);

export type DraftCart = { items: CartItem[]; promotionCode?: string | null; customerName?: string; customerId?: string; note?: string; expectedQuote?: string };
export type DraftQuote = { cart: DraftCart & { expectedQuote: string }; total: number };
type DraftTarget = { reference: string; expectedVersion: number };
type DraftLineChange = { lineChange: { lineNumber: number; quantity?: number; toppings?: string[] } };

export async function latestChatOrder(actor: ChatActor, conversationId: string) {
  return db.transaction(async tx => {
    const [conversation] = await tx.select().from(conversations).where(and(eq(conversations.id, conversationId),
      eq(conversations.storeId, actor.storeId), eq(conversations.channel, actor.kind),
      actor.kind === "CUSTOMER" ? eq(conversations.guestHash, actor.guestHash) : eq(conversations.sellerId, actor.sellerId),
    ));
    if (!conversation) return null;
    const focus = actor.kind === "SELLER" ? conversation.focusOrderId : null;
    const [row] = await tx.select().from(orders).where(and(
      eq(orders.storeId, actor.storeId), focus ? eq(orders.id, focus) : eq(orders.conversationId, conversationId),
      actor.kind === "CUSTOMER" ? eq(orders.guestHash, actor.guestHash) : undefined,
    )).orderBy(desc(orders.createdAt)).limit(1);
    return row ? (await hydrateOrders([row], tx))[0] : null;
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
}

export async function saveDraft(actor: ChatActor, conversationId: string, requestId: string, change: DraftCart | DraftLineChange, target?: DraftTarget) {
  if ("lineChange" in change && !target) throw new AppError(422, "Cần chọn đơn nháp để sửa món.");
  if (actor.kind === "CUSTOMER" && "customerId" in change && change.customerId) throw new AppError(403, "Chỉ người bán được chọn khách đã lưu.");
  return db.transaction(async tx => {
    const [conversation] = await tx.select().from(conversations).where(and(
      eq(conversations.id, conversationId), eq(conversations.storeId, actor.storeId), eq(conversations.channel, actor.kind),
      actor.kind === "CUSTOMER" ? eq(conversations.guestHash, actor.guestHash) : eq(conversations.sellerId, actor.sellerId),
    )).for("update");
    if (!conversation) throw new AppError(404, "Không tìm thấy hội thoại.");

    const requestHash = tokenHash(JSON.stringify(change));
    const [previous] = await tx.select().from(orders).where(and(
      eq(orders.storeId, actor.storeId), eq(orders.conversationId, conversationId),
      target ? target.reference.startsWith("QH-") ? eq(orders.code, target.reference) : eq(orders.id, target.reference) :
        eq(orders.requestKey, requestId),
    )).for("update");
    let draft = previous;
    if (!target && previous) {
      if (requestHash !== previous.requestHash) throw new AppError(409, "Lượt này đã tạo đơn với một giỏ khác.");
      return (await hydrateOrders([previous], tx))[0];
    }
    if (target && actor.kind === "SELLER" && !draft) {
      [draft] = await tx.select().from(orders).where(and(eq(orders.storeId, actor.storeId),
        target.reference.startsWith("QH-") ? eq(orders.code, target.reference) : eq(orders.id, target.reference),
      )).for("update");
    }
    if (target) {
      if (!draft || draft.source === "MENU") throw new AppError(404, "Không tìm thấy đơn nháp trong phiên này.");
      if (draft.status !== "PENDING_CONFIRMATION" || draft.version !== target.expectedVersion) {
        throw new AppError(409, "Đơn đã thay đổi hoặc đã được xác nhận. Vui lòng đọc lại trạng thái mới.");
      }
    } else {
      const [open] = await tx.select({ id: orders.id }).from(orders).where(and(
        eq(orders.storeId, actor.storeId), eq(orders.conversationId, conversationId), eq(orders.status, "PENDING_CONFIRMATION"),
      ));
      if (open) throw new AppError(409, "Hội thoại đã có một đơn chờ xác nhận. Vui lòng đọc và sửa đơn đó.");
    }

    let input: DraftCart;
    if ("lineChange" in change) {
      if (!draft) throw new AppError(404, "Không tìm thấy đơn nháp trong phiên này.");
      const items = await tx.select({
        productId: orderItems.productId, quantity: orderItems.quantity, options: orderItems.options,
        toppingDetails: orderItems.toppingDetails,
      }).from(orderItems).where(eq(orderItems.orderId, draft.id)).orderBy(asc(orderItems.position));
      const cartItems = items.map(cartItemFromOrder);
      const { lineNumber, quantity, toppings } = change.lineChange;
      const line = cartItems[lineNumber - 1];
      if (!line) throw new AppError(422, "Không tìm thấy dòng món cần sửa.");
      if (quantity !== undefined) line.quantity = quantity;
      if (toppings !== undefined) line.toppings = toppings;
      input = { items: cartItems };
    } else {
      input = change;
    }

    const [store] = await tx.select().from(stores).where(eq(stores.id, actor.storeId)).for("share");
    if (!store?.accepting) throw new AppError(409, "Quán đang tạm dừng nhận đơn.");
    await lockCartProducts(tx, store.id, [...quantities(input.items).keys()]);
    const promotionCode = input.promotionCode === undefined ? draft?.promotionCode : input.promotionCode;
    const customer = await customerForOrder(tx, store.id, actor.kind === "CUSTOMER" ? actor.guestHash : draft?.guestHash ?? null, input, draft);
    const quote = await priceStoreCart(store, input.items, { promotionCode, customerId: customer.customerId, lockPromotion: true }, tx);
    if (quote.warnings.length) throw new AppError(422, quote.warnings[0]);
    if (input.expectedQuote && quote.quote !== input.expectedQuote) {
      throw new AppError(409, "Giá hoặc tùy chọn của giỏ vừa đổi. Anh/chị vui lòng hỏi giá mới trước khi chốt lại.");
    }
    const details = {
      ...customer,
      note: input.note ?? draft?.note ?? "",
      subtotal: quote.subtotal, discount: quote.discount, total: quote.total, promotionCode: quote.promotionCode,
    };
    const [row] = draft ? await tx.update(orders).set({ ...details, version: draft.version + 1 }).where(eq(orders.id, draft.id)).returning() :
      await tx.insert(orders).values({ ...details, storeId: store.id, conversationId, requestHash, requestKey: requestId,
        guestHash: actor.kind === "CUSTOMER" ? actor.guestHash : null,
        source: actor.kind === "CUSTOMER" ? "CUSTOMER_CHAT" : "SELLER_CHAT", code: `QH-${randomBytes(5).toString("hex").toUpperCase()}`,
      }).returning();
    if (draft) await tx.delete(orderItems).where(eq(orderItems.orderId, row.id));
    await saveOrderLines(tx, row.id, quote.items);
    await tx.insert(orderEvents).values({ orderId: row.id, status: row.status, version: row.version,
      actorId: actor.kind === "SELLER" ? actor.sellerId : null,
    });
    return packOrder(row, quote.items);
  });
}
