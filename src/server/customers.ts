import { and, asc, desc, eq, exists, inArray, ne, sql } from "drizzle-orm";
import { normalize } from "../lib/domain";
import { db, type Database, type Transaction } from "./db";
import { AppError } from "./errors";
import { customers, orderItems, orders, payments } from "./schema";

const anonymousName = "Khách chat";
export const customerSearchName = (name: string) => normalize(name).trim().replace(/\s+/g, " ");

export async function storeCustomer(source: Database, storeId: string, customerId: string) {
  const [customer] = await source.select({ id: customers.id, name: customers.name }).from(customers)
    .where(and(eq(customers.storeId, storeId), eq(customers.id, customerId)));
  if (!customer) throw new AppError(404, "Không tìm thấy khách tại cửa hàng này.");
  return customer;
}

export async function guestCustomer(source: Database, storeId: string, guestHash: string, name?: string) {
  const matches = await source.select({ id: customers.id, name: customers.name }).from(customers)
    .where(and(eq(customers.storeId, storeId), eq(customers.guestHash, guestHash),
      name === undefined ? undefined : eq(customers.searchName, customerSearchName(name)))).limit(2);
  return matches.length === 1 ? matches[0] : undefined;
}

export async function customerForOrder(tx: Transaction, storeId: string, guestHash: string | null,
  input: { customerName?: string; customerId?: string; draft?: boolean }, previous?: { customerId: string | null; customerName: string }) {
  if (input.customerId) {
    const customer = await storeCustomer(tx, storeId, input.customerId);
    return { customerId: customer.id, customerName: customer.name };
  }
  if (!input.customerName && !previous && guestHash) {
    const customer = await guestCustomer(tx, storeId, guestHash);
    if (customer) return { customerId: customer.id, customerName: customer.name };
  }

  const name = input.customerName ?? previous?.customerName ?? anonymousName;
  const searchName = customerSearchName(name);
  if (previous && (!input.customerName || searchName === customerSearchName(previous.customerName))) {
    return { customerId: previous.customerId, customerName: name };
  }
  if (!searchName || searchName === customerSearchName(anonymousName)) return { customerId: null, customerName: name };
  if (input.draft && guestHash) {
    const customer = await guestCustomer(tx, storeId, guestHash, name);
    return { customerId: customer?.id ?? null, customerName: name };
  }

  const insert = tx.insert(customers).values({ storeId, guestHash, name, searchName });
  const [{ id }] = await (guestHash ? insert.onConflictDoUpdate({
    target: [customers.storeId, customers.guestHash, customers.searchName], set: { name },
  }) : insert).returning({ id: customers.id });
  return { customerId: id, customerName: name };
}

type CustomerLookup = { keyword?: string; customerId?: string; orderCode?: string };
export async function getCustomer(storeId: string, { keyword, customerId, orderCode }: CustomerLookup) {
  const search = customerSearchName(keyword ?? "");
  if (!customerId && !orderCode && !search) return { candidates: [], customer: null };
  return db.transaction(async tx => {
    const match = customerId ? eq(customers.id, customerId) : orderCode ? exists(
      tx.select({ id: orders.id }).from(orders).where(and(eq(orders.storeId, storeId),
        eq(orders.customerId, customers.id), eq(orders.code, orderCode), ne(orders.status, "CUSTOMER_DRAFT"))),
    ) : sql`strpos(${customers.searchName}, ${search}) > 0`;
    const selected = await tx.select({ id: customers.id, name: customers.name }).from(customers)
      .where(and(eq(customers.storeId, storeId), match))
      .orderBy(asc(customers.searchName), asc(customers.id)).limit(9);
    if (selected.length !== 1) {
      const candidates = selected.slice(0, 8);
      if (!candidates.length) return { candidates, customer: null };
      const latest = await tx.selectDistinctOn([orders.customerId], {
        customerId: orders.customerId, code: orders.code, createdAt: orders.createdAt,
      }).from(orders).where(and(eq(orders.storeId, storeId), ne(orders.status, "CUSTOMER_DRAFT"),
        inArray(orders.customerId, candidates.map(row => row.id))))
        .orderBy(asc(orders.customerId), desc(orders.createdAt), desc(orders.id));
      const ordersByCustomer = new Map(latest.map(({ customerId, code, createdAt }) => [customerId, { code, createdAt }]));
      return { candidates: candidates.map(candidate => ({ ...candidate, latestOrder: ordersByCustomer.get(candidate.id) ?? null })),
        moreMatches: selected.length > candidates.length, customer: null };
    }

    const [customer] = selected;
    const recent = await tx.select({ id: orders.id, code: orders.code, total: orders.total, createdAt: orders.createdAt })
      .from(orders).where(and(eq(orders.storeId, storeId), eq(orders.customerId, customer.id),
        exists(tx.select({ id: payments.id }).from(payments).where(and(eq(payments.orderId, orders.id), eq(payments.status, "PAID"))))))
      .orderBy(desc(orders.createdAt), desc(orders.id)).limit(5);
    const items = recent.length ? await tx.select({ orderId: orderItems.orderId, name: orderItems.name, quantity: orderItems.quantity })
      .from(orderItems).where(inArray(orderItems.orderId, recent.map(order => order.id)))
      .orderBy(asc(orderItems.position)) : [];
    return { candidates: [], customer: { ...customer, purchases: recent.map(({ id, ...order }) => ({
      ...order, items: items.filter(item => item.orderId === id).map(({ name, quantity }) => ({ name, quantity })),
    })) } };
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
}
