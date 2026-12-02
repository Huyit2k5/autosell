import { randomUUID } from "node:crypto";
import { afterAll, expect, it } from "vitest";
import { eq, inArray } from "drizzle-orm";

const url = process.env.TEST_DATABASE_URL;
if (!url) throw new Error("Set TEST_DATABASE_URL to a migrated, seeded test database.");
process.env.DATABASE_URL = url;

afterAll(async () => { await (await import("../../src/server/db")).closeDatabase(); });

async function world() {
  const { db } = await import("../../src/server/db");
  const schema = await import("../../src/server/schema");
  const { catalog } = await import("../../src/server/catalog");
  const orders = await import("../../src/server/orders");
  const [store] = await db.select().from(schema.stores).where(eq(schema.stores.slug, "quan-ha"));
  const [owner] = await db.select().from(schema.users).where(eq(schema.users.email, "owner@quanha.local"));
  const products = await catalog(store.id);
  const tea = products.find(product => product.sku === "TS01")!, cake = products.find(product => product.sku === "BK01")!;
  const guest = async () => {
    const hash = randomUUID();
    await db.insert(schema.guestSessions).values({ hash, expires: new Date(Date.now() + 3600000) });
    return hash;
  };
  const place = async (hash: string, items: { productId: string; quantity: number; options: Record<string, string> }[]) => {
    const quote = await orders.quoteCart(store.slug, items, undefined, { guestHash: hash, customerName: "Khách quen" });
    return orders.placeOrder(store.slug, hash, { items, customerName: "Khách quen", note: "", requestKey: randomUUID(), quote: quote.quote });
  };
  const stockOf = async (id: string) => (await db.select().from(schema.inventory).where(eq(schema.inventory.productId, id)))[0].stock;
  const setStock = (id: string, stock: number) => db.update(schema.inventory).set({ stock }).where(eq(schema.inventory.productId, id));
  const complete = async (id: string) => {
    let order = await orders.getOrder(store.id, id);
    for (const to of ["CONFIRMED", "PREPARING", "READY", "COMPLETED"] as const) order = await orders.advanceOrder(store.id, owner.id, id, { to, version: order.version });
  };
  return { db, schema, orders, store, tea, cake, guest, place, stockOf, setStock, complete };
}

it("confirms small orders from returning customers by rule, and leaves everything else to staff", async () => {
  const { db, schema, orders, store, tea, cake, guest, place, stockOf, setStock, complete } = await world();
  const teaStock = await stockOf(tea.id), cakeStock = await stockOf(cake.id);
  try {
    await setStock(tea.id, 50);
    await setStock(cake.id, 50);
    const returning = await guest();
    const first = await place(returning, [{ productId: tea.id, quantity: 1, options: {} }]);

    await db.update(schema.stores).set({ autoConfirmMax: null }).where(eq(schema.stores.id, store.id));
    expect(await orders.autoConfirmOrder(store.id, first.id)).toBeNull();
    await db.update(schema.stores).set({ autoConfirmMax: 100000 }).where(eq(schema.stores.id, store.id));
    expect(await orders.autoConfirmOrder(store.id, first.id)).toBeNull(); // First order: no history yet.
    await complete(first.id);
    const afterFirst = await stockOf(tea.id);

    const second = await place(returning, [{ productId: tea.id, quantity: 2, options: {} }]);
    const confirmed = await orders.autoConfirmOrder(store.id, second.id);
    expect(confirmed).toMatchObject({ id: second.id, status: "CONFIRMED", version: second.version + 1 });
    expect(await stockOf(tea.id)).toBe(afterFirst - 2);
    const [event] = await db.select().from(schema.orderEvents).where(eq(schema.orderEvents.orderId, second.id)).orderBy(schema.orderEvents.version).then(rows => rows.slice(-1));
    expect(event).toMatchObject({ status: "CONFIRMED", actorId: null });
    expect(await orders.autoConfirmOrder(store.id, second.id)).toBeNull(); // Already confirmed.

    expect(await orders.autoConfirmOrder(store.id, (await place(await guest(), [{ productId: tea.id, quantity: 1, options: {} }])).id)).toBeNull();
    const big = await place(returning, [{ productId: tea.id, quantity: 6, options: {} }]);
    expect(await orders.autoConfirmOrder(store.id, big.id)).toBeNull(); // Over the cup limit.
    await db.update(schema.stores).set({ autoConfirmMax: 30000 }).where(eq(schema.stores.id, store.id));
    const pricey = await place(returning, [{ productId: tea.id, quantity: 2, options: {} }]);
    expect(await orders.autoConfirmOrder(store.id, pricey.id)).toBeNull(); // Over the total limit.

    await db.update(schema.stores).set({ autoConfirmMax: 500000 }).where(eq(schema.stores.id, store.id));
    // Stock vanishes between placement and the rule running: nothing is deducted, not even for the first product.
    await setStock(cake.id, 1);
    const racing = await place(returning, [{ productId: tea.id, quantity: 1, options: {} }, { productId: cake.id, quantity: 1, options: {} }]);
    await setStock(cake.id, 0);
    const before = await stockOf(tea.id);
    expect(await orders.autoConfirmOrder(store.id, racing.id)).toBeNull();
    expect(await stockOf(tea.id)).toBe(before);
    expect((await orders.getOrder(store.id, racing.id)).status).toBe("PENDING_CONFIRMATION");
  } finally {
    await db.update(schema.stores).set({ autoConfirmMax: null }).where(eq(schema.stores.id, store.id));
    await setStock(tea.id, teaStock);
    await setStock(cake.id, cakeStock);
  }
});

it("builds the daily brief from real orders and falls back to plain numbers without a model", { timeout: 30000 }, async () => {
  const { db, schema, store, tea, guest, place, complete, setStock, stockOf } = await world();
  const { briefFacts, dailyBrief, plainSummary } = await import("../../src/server/brief");
  const { localDate } = await import("../../src/lib/domain");
  const teaStock = await stockOf(tea.id);
  const hash = await guest();
  await setStock(tea.id, 3);
  const order = await place(hash, [{ productId: tea.id, quantity: 2, options: {} }]);
  await complete(order.id);
  try {
    // Move the order into yesterday so it appears in the brief for today.
    await db.update(schema.orders).set({ createdAt: new Date(Date.now() - 24 * 3600 * 1000) }).where(eq(schema.orders.id, order.id));
    const facts = await briefFacts(store.id, localDate());
    expect(facts.yesterday.cups).toBeGreaterThanOrEqual(2);
    expect(facts.yesterday.revenue).toBeGreaterThanOrEqual(order.total);
    expect(facts.top.map(row => row.name)).toContain(tea.name);
    expect(facts.lowStock).toEqual(expect.arrayContaining([expect.objectContaining({ name: tea.name, stock: 1 })]));
    expect(plainSummary(facts)).toContain("Sắp hết");

    delete process.env.OPENAI_COMPATIBLE_BASE_URL;
    delete process.env.AUTOSELL_MODEL_FIXTURE_PORT;
    const brief = await dailyBrief(store.id);
    expect(brief.summary).toContain("Hôm qua");
    expect((await dailyBrief(store.id)).summary).toBe(brief.summary); // Built once a day.
  } finally {
    await setStock(tea.id, teaStock);
    await db.delete(schema.dailyBriefs).where(inArray(schema.dailyBriefs.storeId, [store.id]));
  }
});

it("suggests restocking a low product by its sales pace, and flags orders left waiting", { timeout: 30000 }, async () => {
  const { db, schema, store, tea, cake, guest, place, complete, setStock, stockOf } = await world();
  const { ownerSuggestions } = await import("../../src/server/brief");
  const teaStock = await stockOf(tea.id), cakeStock = await stockOf(cake.id);
  const hash = await guest();
  await setStock(tea.id, 50);
  const sold = await place(hash, [{ productId: tea.id, quantity: 7, options: {} }]);
  await complete(sold.id);
  const waiting = await place(await guest(), [{ productId: tea.id, quantity: 1, options: {} }]);
  try {
    // Seven cups sold three days ago is one a day; with 3 left the suggestion is the 10-cup minimum.
    await db.update(schema.orders).set({ createdAt: new Date(Date.now() - 3 * 24 * 3600 * 1000) }).where(eq(schema.orders.id, sold.id));
    await db.update(schema.orders).set({ createdAt: new Date(Date.now() - 30 * 60 * 1000) }).where(eq(schema.orders.id, waiting.id));
    await setStock(tea.id, 3);
    await setStock(cake.id, 2); // Never sold in the window: restock only, not also called slow.
    const found = await ownerSuggestions(store.id);
    expect(found).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: "RESTOCK", productId: tea.id, quantity: 10 }),
      expect.objectContaining({ kind: "STUCK" }),
    ]));
    expect(found.some(item => item.id === `restock:${cake.id}`)).toBe(true);
    expect(found.some(item => item.kind === "SLOW" && item.title.startsWith(cake.name))).toBe(false);
    expect(found.find(item => item.kind === "STUCK")!.title).toMatch(/^\d+ đơn chờ xác nhận quá 10 phút$/);

    await setStock(tea.id, 40);
    expect((await ownerSuggestions(store.id)).some(item => item.id === `restock:${tea.id}`)).toBe(false);
  } finally {
    await setStock(tea.id, teaStock);
    await setStock(cake.id, cakeStock);
    await db.update(schema.orders).set({ status: "CANCELLED", reason: "test" }).where(eq(schema.orders.id, waiting.id));
  }
});
