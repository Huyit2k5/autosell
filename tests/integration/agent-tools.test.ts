import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import type { Order } from "../../src/lib/domain";
import type { ChatActor } from "../../src/server/drafts";

const url = process.env.TEST_DATABASE_URL;
if (!url) throw new Error("Set TEST_DATABASE_URL to a migrated, seeded test database.");
process.env.DATABASE_URL = url;

let invoke: (context: "first" | "owner", name: string, input: unknown) => Promise<unknown>;
let close: () => Promise<void>;

beforeAll(async () => {
  const { db, closeDatabase } = await import("../../src/server/db");
  close = closeDatabase;
  const { stores, users, guestSessions } = await import("../../src/server/schema");
  const { findConversation } = await import("../../src/server/agent/conversations");
  const { createTools } = await import("../../src/server/agent/tools");
  const [store] = await db.select().from(stores).where(eq(stores.slug, "quan-ha"));
  const [owner] = await db.select().from(users).where(eq(users.email, "owner@quanha.local"));
  const base = { slug: store.slug, storeId: store.id };
  const first = randomUUID();
  await db.insert(guestSessions).values([first].map(hash => ({ hash, expires: new Date(Date.now() + 3600000) })));
  const actors = {
    first: { ...base, kind: "CUSTOMER", guestHash: first },
    owner: { ...base, kind: "SELLER", sellerId: owner.id, role: "OWNER" },
  } satisfies Record<string, ChatActor>;
  const conversations = await Promise.all(Object.values(actors).map(actor => findConversation(actor, true)));
  invoke = async (context, name, input) => {
    const index = Object.keys(actors).indexOf(context);
    const observe = async (_name: string, _callId: string, _input: unknown, run: () => Promise<unknown>) => run();
    const tools = createTools(actors[context], conversations[index].id, randomUUID(), observe);
    const execute = tools[name]?.execute;
    if (!execute) throw new Error("Tool is not allowed");
    return execute(input, { toolCallId: randomUUID(), messages: [] });
  };
});

afterAll(async () => { if (close) await close(); });

it("executes the nine business tools against seeded PostgreSQL", async () => {
  const tea = await invoke("first", "search_products", { query: "ts tran chau" }) as { products: { id: string; name: string }[] };
  expect(tea.products[0].name).toBe("Trà sữa trân châu");
  const cake = await invoke("first", "search_products", { query: "tiramisu" }) as typeof tea;
  const teaId = tea.products[0].id;
  const items = [{ productId: teaId, quantity: 2, options: { sugar: "less" } }, { productId: cake.products[0].id, quantity: 1, options: {} }];
  expect(await invoke("first", "get_product_options", { productId: teaId })).toMatchObject({ id: teaId, groups: expect.arrayContaining([expect.objectContaining({ code: "sugar" })]) });
  const stock = await invoke("first", "get_product_stock", { productId: teaId, quantity: 2 });
  expect(stock).toMatchObject({ available: true });
  expect(await invoke("first", "get_applicable_promotions", { items })).toMatchObject({ promotions: [{ code: "DEMO10", discount: 10000 }] });
  expect(await invoke("first", "calculate_cart", { items, promotionCode: "demo10" })).toMatchObject({ subtotal: 115000, discount: 10000, total: 105000 });
  const { order } = await invoke("first", "create_draft_order", { items, promotionCode: "DEMO10" }) as { order: Order };
  expect(order).toMatchObject({ status: "PENDING_CONFIRMATION", source: "CUSTOMER_CHAT", version: 1 });
  expect(await invoke("first", "get_order", { reference: order.id })).toMatchObject({ order: { id: order.id } });
  const changed = await invoke("owner", "update_draft_order", { reference: order.code, expectedVersion: 1,
    items: [{ ...items[0], quantity: 3 }, items[1]] }) as { order: Order };
  expect(changed.order).toMatchObject({ id: order.id, version: 2, total: 140000 });
  expect(await invoke("owner", "get_sales_summary", {})).toMatchObject({ count: expect.any(Number), revenue: expect.any(Number) });
});
