import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import type { Order } from "../../src/lib/domain";
import type { ChatActor } from "../../src/server/drafts";

const url = process.env.TEST_DATABASE_URL;
if (!url) throw new Error("Set TEST_DATABASE_URL to a migrated, seeded test database.");
process.env.DATABASE_URL = url;

let invoke: (context: "first" | "second" | "owner", name: string, input: unknown) => Promise<unknown>;
let close: () => Promise<void>;
let checkBudget: () => Promise<unknown>;

beforeAll(async () => {
  const { db, closeDatabase } = await import("../../src/server/db");
  close = closeDatabase;
  const { stores, users, guestSessions } = await import("../../src/server/schema");
  const { findConversation, startRun } = await import("../../src/server/agent/conversations");
  const { createTools } = await import("../../src/server/agent/tools");
  const [store] = await db.select().from(stores).where(eq(stores.slug, "quan-ha"));
  const [owner] = await db.select().from(users).where(eq(users.email, "owner@quanha.local"));
  const base = { slug: store.slug, storeId: store.id };
  const first = randomUUID(), second = randomUUID();
  await db.insert(guestSessions).values([first, second].map(hash => ({ hash, expires: new Date(Date.now() + 3600000) })));
  const actors = {
    first: { ...base, kind: "CUSTOMER", guestHash: first }, second: { ...base, kind: "CUSTOMER", guestHash: second },
    owner: { ...base, kind: "SELLER", sellerId: owner.id, role: "OWNER" },
  } satisfies Record<string, ChatActor>;
  const conversations = await Promise.all(Object.values(actors).map(actor => findConversation(actor, true)));
  checkBudget = () => startRun(actors.second, conversations[1].id, randomUUID(), "test-only", "Xin chào", 1);
  invoke = async (context, name, input) => {
    const index = Object.keys(actors).indexOf(context);
    const observe = async (_name: string, _callId: string, _input: unknown, run: () => Promise<unknown>) => run();
    const tools = createTools(actors[context], conversations[index].id, randomUUID(), observe);
    const execute = tools[name]?.execute;
    if (!execute) throw new Error("Tool is not allowed");
    return execute(input, { toolCallId: randomUUID(), messages: [] });
  };
});

it("rejects a turn before model invocation when the daily budget cannot cover it", async () => {
  await expect(checkBudget()).rejects.toMatchObject({ status: 429 });
});

afterAll(async () => { if (close) await close(); });

it("executes catalog, draft, and daily report tools against seeded PostgreSQL and scopes customer orders", async () => {
  const tea = await invoke("first", "search_products", { query: "ts tran chau" }) as { products: { id: string; name: string }[] };
  expect(tea.products[0].name).toBe("Trà sữa trân châu");
  const cake = await invoke("first", "search_products", { query: "tiramisu" }) as typeof tea;
  const teaId = tea.products[0].id;
  const items = [{ productId: teaId, quantity: 2, options: { sugar: "less" } }, { productId: cake.products[0].id, quantity: 1, options: {} }];
  expect(await invoke("first", "get_product_options", { productId: teaId })).toMatchObject({ id: teaId, groups: expect.arrayContaining([expect.objectContaining({ code: "sugar" })]) });
  const stock = await invoke("first", "get_product_stock", { productId: teaId, quantity: 2 });
  expect(stock).toMatchObject({ available: true });
  expect(stock).not.toHaveProperty("stock");
  expect(await invoke("first", "get_applicable_promotions", { items })).toMatchObject({ promotions: [{ code: "DEMO10", discount: 10000 }] });
  expect(await invoke("first", "calculate_cart", { items, promotionCode: "demo10" })).toMatchObject({ subtotal: 115000, discount: 10000, total: 105000 });
  const { order } = await invoke("first", "create_draft_order", { items, promotionCode: "DEMO10" }) as { order: Order };
  expect(order).toMatchObject({ status: "PENDING_CONFIRMATION", source: "CUSTOMER_CHAT", version: 1 });
  expect(await invoke("first", "get_order", { reference: order.id })).toMatchObject({ order: { id: order.id } });
  await expect(invoke("second", "get_order", { reference: order.id })).rejects.toMatchObject({ status: 404 });
  await expect(invoke("second", "update_draft_order", { reference: order.id, expectedVersion: 1, items })).rejects.toMatchObject({ status: 404 });
  await expect(invoke("first", "get_order", { reference: order.id, storeId: randomUUID() })).rejects.toThrow();
  const changed = await invoke("owner", "update_draft_order", { reference: order.code, expectedVersion: 1,
    items: [{ ...items[0], quantity: 3 }, items[1]] }) as { order: Order };
  expect(changed.order).toMatchObject({ id: order.id, version: 2, total: 140000 });
  expect(await invoke("owner", "get_sales_summary", {})).toMatchObject({ count: expect.any(Number), revenue: expect.any(Number) });
  await expect(invoke("first", "get_sales_summary", {})).rejects.toThrow("Tool is not allowed");
});

it("recommends at most three in-budget carts with the requested quantities, options, and no draft", async () => {
  const request = { budget: 150000, drinks: 2, snacks: 1, drinkOptions: { sugar: "less", size: "l" } };
  const { combos } = await invoke("second", "recommend_combos", request) as {
    combos: { total: number; items: Order["items"] }[];
  };
  expect(combos).toHaveLength(3);
  for (const combo of combos) {
    expect(combo.total).toBeLessThanOrEqual(request.budget);
    expect(combo.items.reduce((total, item) => total + item.quantity, 0)).toBe(3);
    expect(combo.items.filter(item => item.options.sugar === "less" && item.options.size === "l")
      .reduce((total, item) => total + item.quantity, 0)).toBe(2);
    expect(combo.items.map(item => item.name)).not.toContain("Croissant");
    expect(await invoke("second", "calculate_cart", { items: combo.items.map(({ productId, quantity, options }) =>
      ({ productId, quantity, options })) })).toMatchObject({ total: combo.total });
  }
  expect(await invoke("second", "recommend_combos", { ...request, budget: 1000 })).toMatchObject({ combos: [] });
  expect(await invoke("second", "get_order", {})).toEqual({ order: null });
});
