import { randomBytes } from "node:crypto";
import { and, asc, desc, eq, gt, ilike, inArray, isNull, lte, ne, or, sql } from "drizzle-orm";
import type { z } from "zod";
import { cartItemFromOrder, type CartItem, type Order, type OrderLine, type OrderStatus } from "../lib/domain";
import { estimateCartNutrition } from "../lib/nutrition";
import { tokenHash } from "./auth";
import { catalog, publicStore, storeBySlug } from "./catalog";
import { customerForOrder, guestCustomer, storeCustomer } from "./customers";
import { db, type Database, type Transaction } from "./db";
import { AppError } from "./errors";
import { configureToppings, priceCart, promotionAmount, quantities } from "./pricing";
import { guestSessions, inventory, inventoryMovements, orderEvents, orderItems, orders, payments, products, promotions, stores } from "./schema";
import type { checkout, promotionSettings, transition } from "./validation";

type StoreQuoteOptions = { promotionCode?: string | null; customerId?: string | null; lockPromotion?: boolean };
export type PromotionCustomer = { guestHash: string; customerName?: string } | { customerId: string };

function promotionScope(storeId: string, customerId?: string | null) {
  const publicOffer = isNull(promotions.customerId);
  return and(eq(promotions.storeId, storeId), customerId ? or(publicOffer, eq(promotions.customerId, customerId)) : publicOffer);
}

async function promotionCustomer(source: Database, storeId: string, customer?: PromotionCustomer) {
  if (!customer) return;
  if ("customerId" in customer) return (await storeCustomer(source, storeId, customer.customerId)).id;
  return (await guestCustomer(source, storeId, customer.guestHash, customer.customerName))?.id;
}

export async function priceStoreCart(store: typeof stores.$inferSelect, items: CartItem[],
  { promotionCode, customerId, lockPromotion }: StoreQuoteOptions = {}, source: Database = db) {
  const code = promotionCode?.trim().toUpperCase();
  let promotion;
  if (code) {
    const query = source.select().from(promotions).where(and(promotionScope(store.id, customerId), eq(promotions.code, code)));
    [promotion] = await (lockPromotion ? query.for("share") : query);
  }
  const menu = await catalog(store.id, { ids: [...quantities(items).keys()] }, source);
  const quote = priceCart(items, menu, store.accepting, code ? { code, promotion } : undefined);
  return { ...quote, nutrition: estimateCartNutrition(quote.items, menu) };
}

export async function quoteCart(slug: string, items: CartItem[], promotionCode?: string, customer?: PromotionCustomer) {
  return db.transaction(async tx => {
    const store = await storeBySlug(slug, tx);
    return priceStoreCart(store, items, { promotionCode, customerId: await promotionCustomer(tx, store.id, customer) }, tx);
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
}

export async function applicablePromotions(slug: string, items: CartItem[], customer?: PromotionCustomer) {
  return db.transaction(async tx => {
    const store = await storeBySlug(slug, tx);
    const { subtotal } = await priceStoreCart(store, items, {}, tx);
    const customerId = await promotionCustomer(tx, store.id, customer);
    const now = new Date();
    const offers = await tx.select().from(promotions).where(and(promotionScope(store.id, customerId), eq(promotions.isActive, true),
      lte(promotions.startAt, now), gt(promotions.endAt, now), lte(promotions.minSpend, subtotal)))
      .orderBy(asc(promotions.code)).limit(100);
    return { subtotal, promotions: offers.map(offer => ({ code: offer.code, discount: promotionAmount(offer, subtotal, now) }))
      .filter(offer => offer.discount > 0) };
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
}

export async function savePromotion(storeId: string, values: z.infer<typeof promotionSettings>) {
  return db.transaction(async tx => {
    if (values.customerId) await storeCustomer(tx, storeId, values.customerId);
    const [saved] = await tx.insert(promotions).values({ ...values, storeId })
      .onConflictDoUpdate({ target: [promotions.storeId, promotions.code], set: values }).returning();
    return saved;
  });
}

export function packOrder(row: typeof orders.$inferSelect, items: OrderLine[]): Order {
  const { id, code, customerName, note, status, total, version, reason, createdAt, source, subtotal, discount, promotionCode } = row;
  return { id, code, customerName, note, status, total, version, reason, createdAt: createdAt.toISOString(), items, source, subtotal, discount, promotionCode };
}

export async function saveOrderLines(tx: Transaction, orderId: string, lines: OrderLine[]) {
  await tx.insert(orderItems).values(lines.map(({ toppings: _, ...line }, position) => ({ ...line, orderId, position })));
}

export async function hydrateOrders(rows: (typeof orders.$inferSelect)[], source: Database = db) {
  if (!rows.length) return [];
  const items = await source.select().from(orderItems).where(inArray(orderItems.orderId, rows.map(row => row.id)))
    .orderBy(asc(orderItems.position));
  const grouped = new Map<string, OrderLine[]>();
  for (const { id: _, orderId, position: __, toppingDetails, ...item } of items) {
    const group = grouped.get(orderId) ?? [];
    group.push(toppingDetails.length ? { ...item, ...cartItemFromOrder({ ...item, toppingDetails }), toppingDetails } : item);
    grouped.set(orderId, group);
  }
  const chatIds = rows.filter(row => row.source !== "MENU").map(row => row.id);
  const paymentIds = new Map<string, string>();
  if (chatIds.length) {
    const requests = await source.select({ id: payments.id, orderId: payments.orderId }).from(payments)
      .where(and(inArray(payments.orderId, chatIds), eq(payments.provider, "MOCK")))
      .orderBy(asc(payments.createdAt), asc(payments.id));
    for (const request of requests) paymentIds.set(request.orderId, request.id);
  }
  return rows.map(row => ({ ...packOrder(row, grouped.get(row.id) ?? []), paymentId: paymentIds.get(row.id) }));
}

export async function placeOrder(slug: string, guestHash: string, input: z.infer<typeof checkout>) {
  return db.transaction(async tx => {
    const [session] = await tx.select().from(guestSessions).where(and(eq(guestSessions.hash, guestHash), gt(guestSessions.expires, new Date()))).for("update");
    if (!session) throw new AppError(401, "Phiên đặt hàng đã hết hạn. Vui lòng thử lại.");
    const store = await storeBySlug(slug, tx);
    const requestHash = tokenHash(JSON.stringify([input.items, input.quote, input.customerName, input.note, ...(input.promotionCode ? [input.promotionCode] : [])]));
    const [previous] = await tx.select().from(orders).where(and(eq(orders.guestHash, guestHash), eq(orders.requestKey, input.requestKey)));
    if (previous) {
      if (previous.storeId !== store.id || previous.requestHash !== requestHash) throw new AppError(409, "Yêu cầu này đã được dùng cho một đơn khác.");
      return (await hydrateOrders([previous], tx))[0];
    }
    const [current] = await tx.select().from(stores).where(eq(stores.id, store.id)).for("share");
    if (!current.accepting) throw new AppError(409, "Quán đang tạm dừng nhận đơn. Giỏ hàng của bạn vẫn được giữ.");
    const ids = [...quantities(input.items).keys()];
    await lockCartProducts(tx, store.id, ids);
    const customer = await customerForOrder(tx, store.id, guestHash, input);
    const quote = await priceStoreCart(current, input.items, { promotionCode: input.promotionCode, customerId: customer.customerId, lockPromotion: true }, tx);
    if (quote.warnings.length) throw new AppError(422, quote.warnings[0], quote);
    if (quote.quote !== input.quote) throw new AppError(409, "Giá hoặc tùy chọn vừa thay đổi. Hãy kiểm tra lại tổng tiền.", quote);
    const [row] = await tx.insert(orders).values({
      storeId: store.id, guestHash, requestKey: input.requestKey, requestHash,
      code: `QH-${randomBytes(5).toString("hex").toUpperCase()}`,
      ...customer,
      note: input.note, total: quote.total, subtotal: quote.subtotal, discount: quote.discount, promotionCode: quote.promotionCode,
    }).returning();
    await saveOrderLines(tx, row.id, quote.items);
    await tx.insert(orderEvents).values({ orderId: row.id, status: row.status, version: row.version });
    return packOrder(row, quote.items);
  });
}

export async function getOrder(storeId: string, reference: string, guestHash?: string, conversationId?: string) {
  return db.transaction(async tx => {
    const [row] = await tx.select().from(orders).where(and(
      eq(orders.storeId, storeId), reference.startsWith("QH-") ? eq(orders.code, reference) : eq(orders.id, reference),
      guestHash ? eq(orders.guestHash, guestHash) : ne(orders.status, "CUSTOMER_DRAFT"),
      conversationId ? eq(orders.conversationId, conversationId) : undefined,
    ));
    if (!row) throw new AppError(404, "Không tìm thấy đơn trong phiên này.");
    const [result] = await hydrateOrders([row], tx);
    const history = await tx.select({ status: orderEvents.status, time: orderEvents.createdAt })
      .from(orderEvents).where(eq(orderEvents.orderId, row.id)).orderBy(asc(orderEvents.version));
    result.history = history.map(event => ({ ...event, time: event.time.toISOString() }));
    return result;
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
}

export async function trackedOrder(slug: string, id: string, guestHash: string) {
  const store = await storeBySlug(slug);
  return { order: await getOrder(store.id, id, guestHash), store: publicStore(store) };
}

export async function queue(storeId: string) {
  return hydrateOrders(await db.select().from(orders).where(and(eq(orders.storeId, storeId),
    inArray(orders.status, ["PENDING_CONFIRMATION", "CONFIRMED", "PAYMENT_PENDING", "PAYMENT_FAILED", "PAID", "PREPARING", "READY"]),
  )).orderBy(asc(orders.createdAt)).limit(200));
}

const vietnamDay = (value: typeof orders.createdAt | typeof payments.paidAt) =>
  sql`(${value} at time zone 'Asia/Ho_Chi_Minh')::date`;

export async function history(storeId: string, filters: { date?: string; status?: OrderStatus; code?: string }) {
  return hydrateOrders(await db.select().from(orders).where(and(eq(orders.storeId, storeId),
    ne(orders.status, "CUSTOMER_DRAFT"),
    filters.date ? sql`${vietnamDay(orders.createdAt)} = ${filters.date}::date` : undefined,
    filters.status ? eq(orders.status, filters.status) : undefined,
    filters.code ? ilike(orders.code, `%${filters.code.replace(/[%_\\]/g, "")}%`) : undefined,
  )).orderBy(desc(orders.createdAt)).limit(200));
}

export async function salesReport(storeId: string, from: string, to: string) {
  const queriedAt = new Date().toISOString();
  const [totals] = await db.select({ count: sql<number>`count(*)::int`, revenue: sql<string>`coalesce(sum(${payments.amount}), 0)` })
    .from(payments).innerJoin(orders, eq(orders.id, payments.orderId))
    .where(and(eq(orders.storeId, storeId), eq(payments.status, "PAID"),
      sql`${payments.paidAt} >= (${from}::date::timestamp at time zone 'Asia/Ho_Chi_Minh')`,
      sql`${payments.paidAt} < ((${to}::date + 1)::timestamp at time zone 'Asia/Ho_Chi_Minh')`));
  return { count: totals.count, revenue: Number(totals.revenue), from, to, queriedAt, timeZone: "Asia/Ho_Chi_Minh" };
}

export async function dailyReport(storeId: string, date: string) {
  const { count, revenue } = await salesReport(storeId, date, date);
  return { count, revenue, date };
}

const allowed: Record<OrderStatus, readonly OrderStatus[]> = {
  CUSTOMER_DRAFT: [],
  PENDING_CONFIRMATION: ["CONFIRMED", "CANCELLED"],
  CONFIRMED: ["PREPARING", "CANCELLED"],
  PAYMENT_PENDING: ["CANCELLED"],
  PAYMENT_FAILED: ["CANCELLED"],
  PAID: ["PREPARING"],
  PREPARING: ["READY", "CANCELLED"],
  READY: ["COMPLETED", "CANCELLED"],
  COMPLETED: [],
  CANCELLED: [],
};

export function lockCartProducts(tx: Transaction, storeId: string, ids: string[]) {
  return tx.select().from(products).where(and(eq(products.storeId, storeId), inArray(products.id, ids)))
    .orderBy(asc(products.id)).for("share");
}

export async function moveStock(tx: Transaction, storeId: string, actorId: string | null, id: string, take: boolean) {
  const items = await tx.select().from(orderItems).where(eq(orderItems.orderId, id));
  const counts = quantities(items);
  if (take) {
    const saleItems = await lockCartProducts(tx, storeId, [...counts.keys()]);
    const hidden = saleItems.find(item => !item.active);
    if (hidden) throw new AppError(409, `${hidden.name} đã ngừng bán. Bạn có thể từ chối đơn và báo lý do.`);
    const productsById = new Map(saleItems.map(product => [product.id, product]));
    for (const item of items) {
      if (!item.toppingDetails.length) continue;
      const product = productsById.get(item.productId);
      if (!product || configureToppings(product, cartItemFromOrder(item).toppings).error) {
        throw new AppError(409, `Topping của ${item.name} không còn khả dụng. Vui lòng kiểm tra lại đơn.`);
      }
    }
  }
  const stocks = await tx.select().from(inventory).where(inArray(inventory.productId, [...counts.keys()]))
    .orderBy(asc(inventory.productId)).for("update");
  if (stocks.length !== counts.size) throw new AppError(409, "Tồn kho của một món không còn khả dụng.");
  for (const entry of stocks) {
    const quantity = counts.get(entry.productId)!;
    const delta = take ? -quantity : quantity;
    if (entry.stock + delta < 0) {
      const item = items.find(row => row.productId === entry.productId)!;
      throw new AppError(409, `${item.name} chỉ còn ${entry.stock} ly. Vui lòng kiểm tra tồn hoặc từ chối đơn.`);
    }
    await tx.update(inventory).set({ stock: entry.stock + delta }).where(eq(inventory.productId, entry.productId));
    await tx.insert(inventoryMovements).values({ productId: entry.productId, orderId: id, actorId, kind: take ? "RESERVE" : "RELEASE", delta });
  }
}

export async function advanceOrder(storeId: string, actorId: string, id: string, input: z.infer<typeof transition>) {
  return db.transaction(async tx => {
    const [order] = await tx.select().from(orders).where(and(
      eq(orders.id, id), eq(orders.storeId, storeId), ne(orders.status, "CUSTOMER_DRAFT"),
    )).for("update");
    if (!order) throw new AppError(404, "Không tìm thấy đơn.");
    if (order.source !== "MENU" && input.to === "CONFIRMED") throw new AppError(409, "Đơn chat phải được duyệt bằng mã xác nhận.");
    if (order.source !== "MENU" && input.to === "CANCELLED" && ["PAID", "PREPARING", "READY"].includes(order.status)) {
      throw new AppError(409, "Không thể hủy đơn chat đã thanh toán.");
    }
    if (input.to === order.status && input.version + 1 === order.version) {
      const [record] = await tx.select().from(orderEvents).where(and(eq(orderEvents.orderId, id), eq(orderEvents.version, order.version)));
      if (record?.actorId === actorId && record.reason === (input.reason ?? null)) return (await hydrateOrders([order], tx))[0];
    }
    if (order.version !== input.version) throw new AppError(409, "Đơn vừa được cập nhật. Vui lòng xem lại trạng thái mới.");
    if (!allowed[order.status].includes(input.to)) throw new AppError(409, "Đơn hiện không thể chuyển sang trạng thái này.");
    if (input.to === "CONFIRMED") await moveStock(tx, storeId, actorId, id, true);
    if (input.to === "CANCELLED" && ["CONFIRMED", "PAYMENT_PENDING", "PAYMENT_FAILED"].includes(order.status)) {
      await moveStock(tx, storeId, actorId, id, false);
      await tx.update(payments).set({ status: "FAILED" }).where(and(eq(payments.orderId, id), eq(payments.status, "PENDING")));
    }
    if (input.to === "COMPLETED" && order.source === "MENU") await tx.insert(payments).values({ orderId: id, actorId, amount: order.total });
    const reason = input.to === "CANCELLED" ? input.reason! : null;
    const updated = await recordOrderStatus(tx, order, input.to, actorId, reason);
    return (await hydrateOrders([updated], tx))[0];
  });
}

export const AUTO_CONFIRM_MAX_CUPS = 5;

// Plain rules, no model: a small menu order from a customer who has already collected an order is confirmed by the system.
// A null actor marks the system in order_events and stock movements. Anything that does not pass stays for staff, as before.
export async function autoConfirmOrder(storeId: string, id: string) {
  return db.transaction(async tx => {
    const [store] = await tx.select().from(stores).where(eq(stores.id, storeId)).for("share");
    if (!store?.accepting || !store.autoConfirmMax) return null;
    const [order] = await tx.select().from(orders).where(and(eq(orders.id, id), eq(orders.storeId, storeId))).for("update");
    if (!order || order.source !== "MENU" || order.status !== "PENDING_CONFIRMATION" || order.total > store.autoConfirmMax) return null;
    const lines = await tx.select({ quantity: orderItems.quantity }).from(orderItems).where(eq(orderItems.orderId, id));
    if (lines.reduce((sum, line) => sum + line.quantity, 0) > AUTO_CONFIRM_MAX_CUPS) return null;
    const [session] = await tx.select({ accountId: guestSessions.accountId }).from(guestSessions).where(eq(guestSessions.hash, order.guestHash!));
    const sameCustomer = session?.accountId
      ? inArray(orders.guestHash, tx.select({ hash: guestSessions.hash }).from(guestSessions).where(eq(guestSessions.accountId, session.accountId)))
      : eq(orders.guestHash, order.guestHash!);
    const [returning] = await tx.select({ id: orders.id }).from(orders)
      .where(and(eq(orders.storeId, storeId), eq(orders.status, "COMPLETED"), sameCustomer)).limit(1);
    if (!returning) return null;
    // A nested transaction is a savepoint, so a shortfall on the second product undoes the first product's deduction.
    try { await tx.transaction(inner => moveStock(inner, storeId, null, id, true)); }
    catch (error) {
      if (error instanceof AppError) return null; // Short on stock or a topping gone: staff decide.
      throw error;
    }
    const updated = await recordOrderStatus(tx, order, "CONFIRMED", null);
    return (await hydrateOrders([updated], tx))[0];
  });
}

export async function recordOrderStatus(tx: Transaction, order: typeof orders.$inferSelect, status: OrderStatus, actorId: string | null, reason: string | null = null) {
  const version = order.version + 1;
  const submittedAt = order.status === "CUSTOMER_DRAFT" && status === "PENDING_CONFIRMATION" ? { createdAt: new Date() } : {};
  const [updated] = await tx.update(orders).set({ version, status, reason, ...submittedAt }).where(eq(orders.id, order.id)).returning();
  await tx.insert(orderEvents).values({ orderId: order.id, actorId, status, version, reason, ...submittedAt });
  return updated;
}
