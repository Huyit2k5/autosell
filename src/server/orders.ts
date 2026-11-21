import { randomBytes } from "node:crypto";
import { and, asc, desc, eq, gt, ilike, inArray, sql } from "drizzle-orm";
import type { z } from "zod";
import type { CartItem, Order, OrderLine, OrderStatus, Product } from "../lib/domain";
import { tokenHash } from "./auth";
import { catalog, publicStore, storeBySlug } from "./catalog";
import { db, type Database, type Transaction } from "./db";
import { AppError } from "./errors";
import { guestSessions, inventory, inventoryMovements, orderEvents, orderItems, orders, payments, products, stores } from "./schema";
import type { checkout, transition } from "./validation";

function quantities(items: CartItem[]) {
  const result = new Map<string, number>();
  for (const row of items) result.set(row.productId, (result.get(row.productId) ?? 0) + row.quantity);
  return result;
}

function priceCart(items: CartItem[], menu: Product[], accepting: boolean) {
  const counts = quantities(items);
  const productsById = new Map(menu.map(product => [product.id, product]));
  const lines = items.map((item): OrderLine => {
    const product = productsById.get(item.productId);
    if (!product?.active) throw new AppError(422, "Có món đã ngừng bán. Vui lòng kiểm tra giỏ.", { productId: item.productId });
    if (product.stock < (counts.get(product.id) ?? 0)) {
      throw new AppError(422, `${product.name} chỉ còn ${product.stock} ly.`, { productId: product.id });
    }
    if (Object.keys(item.options).some(code => !product.groups.some(group => group.code === code))) {
      throw new AppError(422, `Tùy chọn của ${product.name} đã thay đổi. Vui lòng chọn lại món.`, { productId: product.id });
    }
    const labels: string[] = [];
    const options: CartItem["options"] = {};
    let unitPrice = product.price;
    for (const group of product.groups) {
      const id = item.options[group.code];
      const selected = id ? group.choices.find(choice => choice.code === id) : group.choices[0];
      if (!selected) throw new AppError(422, `Tùy chọn của ${product.name} không còn hợp lệ.`, { productId: product.id });
      options[group.code] = selected.code;
      labels.push(selected.label);
      unitPrice += selected.extra;
    }
    return { ...item, options, labels, name: product.name, unitPrice, total: unitPrice * item.quantity };
  });
  const total = lines.reduce((sum, item) => sum + item.total, 0);
  if (total > 100000000) throw new AppError(422, "Vui lòng chia giỏ thành các đơn nhỏ hơn.");
  return { items: lines, total, accepting, quote: tokenHash(JSON.stringify(lines)) };
}

export async function quoteCart(slug: string, items: CartItem[]) {
  return db.transaction(async tx => {
    const store = await storeBySlug(slug, tx);
    return priceCart(items, await catalog(store.id, { ids: [...quantities(items).keys()] }, tx), store.accepting);
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
}

function pack(row: typeof orders.$inferSelect, items: OrderLine[]): Order {
  const { id, code, customerName, note, status, total, version, reason, createdAt, source } = row;
  return { id, code, customerName, note, status, total, version, reason, createdAt: createdAt.toISOString(), items, source };
}

async function hydrate(rows: (typeof orders.$inferSelect)[], source: Database = db) {
  if (!rows.length) return [];
  const items = await source.select().from(orderItems).where(inArray(orderItems.orderId, rows.map(row => row.id)))
    .orderBy(asc(orderItems.position));
  const grouped = new Map<string, OrderLine[]>();
  for (const { id: _, orderId, position: __, ...item } of items) {
    const group = grouped.get(orderId) ?? [];
    group.push(item);
    grouped.set(orderId, group);
  }
  return rows.map(row => pack(row, grouped.get(row.id) ?? []));
}

export async function placeOrder(slug: string, guestHash: string, input: z.infer<typeof checkout>) {
  return db.transaction(async tx => {
    const [session] = await tx.select().from(guestSessions).where(and(eq(guestSessions.hash, guestHash), gt(guestSessions.expires, new Date()))).for("update");
    if (!session) throw new AppError(401, "Phiên đặt hàng đã hết hạn. Vui lòng thử lại.");
    const store = await storeBySlug(slug, tx);
    const requestHash = tokenHash(JSON.stringify([input.items, input.quote, input.customerName, input.note]));
    const [previous] = await tx.select().from(orders).where(and(eq(orders.guestHash, guestHash), eq(orders.requestKey, input.requestKey)));
    if (previous) {
      if (previous.storeId !== store.id || previous.requestHash !== requestHash) throw new AppError(409, "Yêu cầu này đã được dùng cho một đơn khác.");
      return (await hydrate([previous], tx))[0];
    }
    const [current] = await tx.select().from(stores).where(eq(stores.id, store.id)).for("share");
    if (!current.accepting) throw new AppError(409, "Quán đang tạm dừng nhận đơn. Giỏ hàng của bạn vẫn được giữ.");
    const ids = [...quantities(input.items).keys()];
    await tx.select({ id: products.id }).from(products)
      .where(and(eq(products.storeId, store.id), inArray(products.id, ids))).orderBy(asc(products.id)).for("share");
    const quote = priceCart(input.items, await catalog(store.id, { ids }, tx), true);
    if (quote.quote !== input.quote) throw new AppError(409, "Giá hoặc tùy chọn vừa thay đổi. Hãy kiểm tra lại tổng tiền.", quote);
    const [row] = await tx.insert(orders).values({
      storeId: store.id, guestHash, requestKey: input.requestKey, requestHash,
      code: `QH-${randomBytes(5).toString("hex").toUpperCase()}`,
      customerName: input.customerName, note: input.note, total: quote.total, subtotal: quote.total,
    }).returning();
    await tx.insert(orderItems).values(quote.items.map((item, position) => ({ ...item, orderId: row.id, position })));
    await tx.insert(orderEvents).values({ orderId: row.id, status: row.status, version: row.version });
    return pack(row, quote.items);
  });
}

export async function getOrder(storeId: string, id: string, guestHash?: string) {
  return db.transaction(async tx => {
    const [row] = await tx.select().from(orders).where(and(
      eq(orders.storeId, storeId), eq(orders.id, id), guestHash ? eq(orders.guestHash, guestHash) : undefined,
    ));
    if (!row) throw new AppError(404, "Không tìm thấy đơn trong phiên này.");
    const [result] = await hydrate([row], tx);
    const history = await tx.select({ status: orderEvents.status, time: orderEvents.createdAt })
      .from(orderEvents).where(eq(orderEvents.orderId, id)).orderBy(asc(orderEvents.version));
    result.history = history.map(event => ({ ...event, time: event.time.toISOString() }));
    return result;
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
}

export async function trackedOrder(slug: string, id: string, guestHash: string) {
  const store = await storeBySlug(slug);
  return { order: await getOrder(store.id, id, guestHash), store: publicStore(store) };
}

export async function queue(storeId: string) {
  return hydrate(await db.select().from(orders).where(and(eq(orders.storeId, storeId),
    inArray(orders.status, ["PENDING_CONFIRMATION", "CONFIRMED", "PREPARING", "READY"]),
  )).orderBy(asc(orders.createdAt)).limit(200));
}

const vietnamDay = (value: typeof orders.createdAt | typeof payments.paidAt) =>
  sql`(${value} at time zone 'Asia/Ho_Chi_Minh')::date`;

export async function history(storeId: string, filters: { date?: string; status?: OrderStatus; code?: string }) {
  return hydrate(await db.select().from(orders).where(and(eq(orders.storeId, storeId),
    filters.date ? sql`${vietnamDay(orders.createdAt)} = ${filters.date}::date` : undefined,
    filters.status ? eq(orders.status, filters.status) : undefined,
    filters.code ? ilike(orders.code, `%${filters.code.replace(/[%_\\]/g, "")}%`) : undefined,
  )).orderBy(desc(orders.createdAt)).limit(200));
}

export async function dailyReport(storeId: string, date: string) {
  const [totals] = await db.select({ count: sql<number>`count(*)::int`, revenue: sql<string>`coalesce(sum(${payments.amount}), 0)` })
    .from(payments).innerJoin(orders, eq(orders.id, payments.orderId))
    .where(and(eq(orders.storeId, storeId), sql`${vietnamDay(payments.paidAt)} = ${date}::date`));
  return { count: totals.count, revenue: Number(totals.revenue), date };
}

const allowed: Record<OrderStatus, readonly OrderStatus[]> = {
  PENDING_CONFIRMATION: ["CONFIRMED", "CANCELLED"],
  CONFIRMED: ["PREPARING", "CANCELLED"],
  PREPARING: ["READY", "CANCELLED"],
  READY: ["COMPLETED", "CANCELLED"],
  COMPLETED: [],
  CANCELLED: [],
};

async function moveStock(tx: Transaction, storeId: string, actorId: string, id: string, take: boolean) {
  const items = await tx.select().from(orderItems).where(eq(orderItems.orderId, id));
  const counts = quantities(items);
  if (take) {
    const saleItems = await tx.select().from(products)
      .where(and(eq(products.storeId, storeId), inArray(products.id, [...counts.keys()])))
      .orderBy(asc(products.id)).for("share");
    const hidden = saleItems.find(item => !item.active);
    if (hidden) throw new AppError(409, `${hidden.name} đã ngừng bán. Bạn có thể từ chối đơn và báo lý do.`);
  }
  const stocks = await tx.select().from(inventory).where(inArray(inventory.productId, [...counts.keys()]))
    .orderBy(asc(inventory.productId)).for("update");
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
    const [order] = await tx.select().from(orders).where(and(eq(orders.id, id), eq(orders.storeId, storeId))).for("update");
    if (!order) throw new AppError(404, "Không tìm thấy đơn.");
    if (input.to === order.status && input.version + 1 === order.version) {
      const [record] = await tx.select().from(orderEvents).where(and(eq(orderEvents.orderId, id), eq(orderEvents.version, order.version)));
      if (record.actorId === actorId && record.reason === (input.reason ?? null)) return (await hydrate([order], tx))[0];
    }
    if (order.version !== input.version) throw new AppError(409, "Đơn vừa được cập nhật. Vui lòng xem lại trạng thái mới.");
    if (!allowed[order.status].includes(input.to)) throw new AppError(409, "Đơn hiện không thể chuyển sang trạng thái này.");
    if (input.to === "CONFIRMED") await moveStock(tx, storeId, actorId, id, true);
    if (input.to === "CANCELLED" && order.status === "CONFIRMED") await moveStock(tx, storeId, actorId, id, false);
    if (input.to === "COMPLETED") await tx.insert(payments).values({ orderId: id, actorId, amount: order.total });
    const version = order.version + 1;
    const reason = input.to === "CANCELLED" ? input.reason! : null;
    const [updated] = await tx.update(orders).set({ version, status: input.to, reason }).where(eq(orders.id, id)).returning();
    await tx.insert(orderEvents).values({ orderId: id, actorId, status: input.to, version, reason });
    return (await hydrate([updated], tx))[0];
  });
}
