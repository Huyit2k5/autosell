import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it } from "vitest";
import { eq, sql } from "drizzle-orm";
import type { Order } from "../../src/lib/domain";
import type { ChatActor } from "../../src/server/drafts";

const url = process.env.TEST_DATABASE_URL;
if (!url) throw new Error("Set TEST_DATABASE_URL to a migrated, seeded test database.");
process.env.DATABASE_URL = url;

let invoke: (context: "first" | "second" | "owner" | "staff", name: string, input: unknown) => Promise<unknown>;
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
  const [staff] = await db.select().from(users).where(eq(users.email, "staff@quanha.local"));
  const base = { slug: store.slug, storeId: store.id };
  const first = randomUUID(), second = randomUUID();
  await db.insert(guestSessions).values([first, second].map(hash => ({ hash, expires: new Date(Date.now() + 3600000) })));
  const actors = {
    first: { ...base, kind: "CUSTOMER", guestHash: first }, second: { ...base, kind: "CUSTOMER", guestHash: second },
    owner: { ...base, kind: "SELLER", sellerId: owner.id, role: "OWNER" },
    staff: { ...base, kind: "SELLER", sellerId: staff.id, role: "STAFF" },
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
  expect(await invoke("first", "set_cart", { items })).toMatchObject({ cart: items, total: 115000, accepting: true });
  await expect(invoke("first", "set_cart", { items: [{ ...items[0], quantity: 51 }] })).rejects.toThrow();
  await expect(invoke("first", "create_draft_order", { items, promotionCode: "DEMO10" })).rejects.toThrow("Tool is not allowed");
  await expect(invoke("owner", "set_cart", { items })).rejects.toThrow("Tool is not allowed");
  // One pending draft per conversation: staff drafts here so the owner's conversation stays free for later tests.
  const { order } = await invoke("staff", "create_draft_order", { items, promotionCode: "DEMO10" }) as { order: Order };
  expect(order).toMatchObject({ status: "PENDING_CONFIRMATION", source: "SELLER_CHAT", version: 1 });
  await expect(invoke("first", "get_order", { reference: order.id })).rejects.toMatchObject({ status: 404 });
  await expect(invoke("second", "get_order", { reference: order.id })).rejects.toMatchObject({ status: 404 });
  await expect(invoke("second", "update_draft_order", { reference: order.id, expectedVersion: 1, items })).rejects.toThrow("Tool is not allowed");
  await expect(invoke("first", "get_order", { reference: order.id, storeId: randomUUID() })).rejects.toThrow();
  const changed = await invoke("owner", "update_draft_order", { reference: order.code, expectedVersion: 1,
    items: [{ ...items[0], quantity: 3 }, items[1]] }) as { order: Order };
  expect(changed.order).toMatchObject({ id: order.id, version: 2, total: 140000 });
  const quantityEdit = { reference: order.code, expectedVersion: 2, quantityChange: { lineNumber: 1, quantity: 4 } };
  await expect(invoke("second", "update_draft_order", quantityEdit)).rejects.toThrow("Tool is not allowed");
  await expect(invoke("owner", "update_draft_order", { ...quantityEdit, expectedVersion: 1 })).rejects.toMatchObject({ status: 409 });
  await expect(invoke("owner", "update_draft_order", { ...quantityEdit, promotionCode: null })).rejects.toMatchObject({ status: 422 });
  await expect(invoke("owner", "update_draft_order", { ...quantityEdit, quantityChange: { lineNumber: 3, quantity: 4 } })).rejects.toMatchObject({ status: 422 });
  await expect(invoke("owner", "update_draft_order", { ...quantityEdit, quantityChange: { lineNumber: 1, quantity: 50 } })).rejects.toMatchObject({ status: 422 });
  expect(await invoke("owner", "update_draft_order", quantityEdit)).toMatchObject({
    order: { id: order.id, version: 3, total: 175000, promotionCode: "DEMO10", discount: 10000,
      items: [{ ...changed.order.items[0], quantity: 4, total: 140000 }, changed.order.items[1]] },
  });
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

it("disambiguates customers and returns paid purchases only within the seller's store", async () => {
  const { db } = await import("../../src/server/db");
  const { customers, orders, payments, stores, users } = await import("../../src/server/schema");
  const [otherStore] = await db.insert(stores).values({ slug: randomUUID(), name: "Cửa hàng khác", hours: "08:00–21:00", address: "Demo" }).returning();
  const [otherLan] = await db.insert(customers).values({ storeId: otherStore.id, name: "Lan", searchName: "lan" }).returning();
  const { candidates } = await invoke("staff", "get_customer", { keyword: "LAN" }) as { candidates: { id: string; name: string }[] };
  expect(candidates.map(row => row.name)).toEqual(expect.arrayContaining(["Nguyễn Thu Lan", "Trần Ngọc Lan"]));
  expect(candidates.map(row => row.id)).not.toContain(otherLan.id);
  await expect(invoke("first", "get_customer", { keyword: "Lan" })).rejects.toThrow("Tool is not allowed");
  expect(await invoke("owner", "get_customer", { customerId: otherLan.id })).toEqual({ candidates: [], customer: null });
  const [product] = (await invoke("owner", "search_products", { query: "tiramisu" }) as { products: { id: string }[] }).products;
  const items = [{ productId: product.id, quantity: 1, options: {} }];
  await expect(invoke("first", "create_draft_order", { customerId: candidates[0].id, items })).rejects.toThrow();
  await expect(invoke("owner", "create_draft_order", { customerId: otherLan.id, items })).rejects.toMatchObject({ status: 404 });

  const { order } = await invoke("owner", "create_draft_order", { customerId: candidates[0].id, items }) as { order: Order };
  expect(order.customerName).toBe(candidates[0].name);
  const lookup = { orderCode: order.code.toLowerCase() };
  const pending = await invoke("owner", "get_customer", lookup) as { customer: { purchases: { code: string }[] } };
  expect(pending.customer.purchases.map(purchase => purchase.code)).not.toContain(order.code);
  const [owner] = await db.select().from(users).where(eq(users.email, "owner@quanha.local"));
  await db.transaction(async tx => {
    await tx.update(orders).set({ status: "PAID" }).where(eq(orders.id, order.id));
    await tx.insert(payments).values({ actorId: owner.id, orderId: order.id, amount: order.total });
  });
  expect(await invoke("owner", "get_customer", lookup)).toMatchObject({ candidates: [], customer: {
    id: candidates[0].id,
    purchases: expect.arrayContaining([expect.objectContaining({ code: order.code, items: [{ name: "Bánh tiramisu", quantity: 1 }] })]),
  } });
});

it("counts payments across inclusive Vietnam dates and restricts the report to the owner", async () => {
  const { db } = await import("../../src/server/db");
  const { guestSessions, orders, payments, stores, users } = await import("../../src/server/schema");
  const [store] = await db.select().from(stores).where(eq(stores.slug, "quan-ha"));
  const [owner] = await db.select().from(users).where(eq(users.email, "owner@quanha.local"));
  const [otherStore] = await db.insert(stores).values({ slug: randomUUID(), name: "Cửa hàng khác", hours: "08:00–21:00", address: "Demo" }).returning();
  const guestHash = randomUUID();
  await db.insert(guestSessions).values({ hash: guestHash, expires: new Date(Date.now() + 3600000) });
  const range = { from: "2021-02-28", to: "2021-03-01" };
  const baseline = await invoke("owner", "get_sales_summary", range) as { count: number; revenue: number };
  const examples = [
    { at: "2021-02-27T16:59:59.999Z", amount: 80000, storeId: store.id },
    { at: "2021-02-27T17:00:00Z", amount: 20000, storeId: store.id },
    { at: "2021-03-01T16:59:59.999Z", amount: 35000, storeId: store.id },
    { at: "2021-03-01T17:00:00Z", amount: 90000, storeId: store.id },
    { at: null, amount: 10000, storeId: store.id },
    { at: "2021-03-01T00:00:00Z", amount: 60000, storeId: otherStore.id },
  ];
  for (const { at, amount, storeId } of examples) {
    const [order] = await db.insert(orders).values({ storeId, guestHash, code: `QH-${randomUUID().slice(-10).toUpperCase()}`,
      customerName: "Khách chat", requestHash: "integration", requestKey: randomUUID(), total: amount, subtotal: amount }).returning();
    await db.insert(payments).values({ orderId: order.id, actorId: owner.id, amount, status: at ? "PAID" : "FAILED", paidAt: at ? new Date(at) : null });
  }
  expect(await invoke("owner", "get_sales_summary", range)).toMatchObject({ ...range, count: baseline.count + 2,
    revenue: baseline.revenue + 55000, queriedAt: expect.any(String), timeZone: "Asia/Ho_Chi_Minh" });
  await expect(invoke("owner", "get_sales_summary", { from: range.to, to: range.from })).rejects.toThrow();
  await expect(invoke("owner", "get_sales_summary", { from: range.from })).rejects.toThrow();
  await expect(invoke("staff", "get_sales_summary", range)).rejects.toThrow("Tool is not allowed");
});

it("filters by group, configured unit price, and stock before ranking products", async () => {
  const filters = { category: "Trà trái cây", minPrice: 36000, maxPrice: 39000, options: { sugar: "less", size: "l" } };
  expect(await invoke("first", "search_products", { filters, inStock: true })).toMatchObject({ ambiguous: false,
    products: [{ sku: "TC01", price: 37000, available: true, selectedOptions: { sugar: "less", size: "l" } }],
  });
  expect(await invoke("first", "search_products", { query: "tra vai", filters })).toMatchObject({
    products: [{ sku: "TC02", price: 39000, available: false }],
  });
  expect(await invoke("first", "search_products", { filters: { ...filters, minPrice: 0, maxPrice: 36999 }, inStock: true })).toMatchObject({ products: [] });
  await expect(invoke("first", "search_products", { filters: { minPrice: 80000, maxPrice: 30000 } })).rejects.toThrow();
});

it("applies guest promotions only to the matching session and pickup name", async () => {
  const { db } = await import("../../src/server/db");
  const { customers, guestSessions, stores } = await import("../../src/server/schema");
  const { placeOrder, quoteCart, savePromotion } = await import("../../src/server/orders");
  const [store] = await db.select().from(stores).where(eq(stores.slug, "quan-ha"));
  const guestHash = randomUUID(), outsider = randomUUID();
  await db.insert(guestSessions).values([guestHash, outsider].map(hash => ({ hash, expires: new Date(Date.now() + 3600000) })));
  const [customer] = await db.insert(customers).values({ storeId: store.id, guestHash, name: "Vy ưu đãi", searchName: "vy uu dai" }).returning();
  const [product] = (await invoke("first", "search_products", { query: "tra dao" }) as { products: { id: string }[] }).products;
  const items = [{ productId: product.id, quantity: 1, options: {} }];
  const code = `VIP-${randomUUID().slice(0, 8).toUpperCase()}`;
  const startAt = new Date(Date.now() - 1000), endAt = new Date(Date.now() + 3600000);
  await savePromotion(store.id, { code, type: "FIXED", value: 5000, minSpend: 25000, startAt, endAt, isActive: true, customerId: customer.id });
  expect(await invoke("first", "get_applicable_promotions", { customerName: customer.name, items })).toMatchObject({ promotions: [] });
  await expect(invoke("first", "get_applicable_promotions", { customerId: customer.id, items })).rejects.toThrow();
  const quote = await quoteCart(store.slug, items, code, { guestHash });
  expect(quote).toMatchObject({ subtotal: 32000, discount: 5000, total: 27000 });
  expect(await quoteCart(store.slug, items, code, { guestHash: outsider, customerName: customer.name })).toMatchObject({ discount: 0 });
  const input = { items, promotionCode: code, customerName: customer.name, note: "", requestKey: randomUUID(), quote: quote.quote };
  await expect(placeOrder(store.slug, outsider, input)).rejects.toMatchObject({ status: 422 });
  await expect(placeOrder(store.slug, guestHash, { ...input, customerName: "Tên khác" })).rejects.toMatchObject({ status: 422 });
  expect(await placeOrder(store.slug, guestHash, input)).toMatchObject({ total: 27000, promotionCode: code });
});

it("rechecks the targeted promotion before approving a seller draft", async () => {
  const { db } = await import("../../src/server/db");
  const { customers, stores, users } = await import("../../src/server/schema");
  const { savePromotion } = await import("../../src/server/orders");
  const { confirmDraft, issueApprovalNonce } = await import("../../src/server/payment/approval");
  const [store] = await db.select().from(stores).where(eq(stores.slug, "quan-ha"));
  const [owner] = await db.select().from(users).where(eq(users.email, "owner@quanha.local"));
  const [lan, other] = await db.insert(customers).values([
    { storeId: store.id, name: "Lan ưu đãi riêng", searchName: "lan uu dai rieng" },
    { storeId: store.id, name: "Minh ưu đãi riêng", searchName: "minh uu dai rieng" },
  ]).returning();
  const [product] = (await invoke("owner", "search_products", { query: "tra dao" }) as { products: { id: string }[] }).products;
  const items = [{ productId: product.id, quantity: 1, options: {} }];
  const code = `LAN-${randomUUID().slice(0, 8).toUpperCase()}`;
  const offer = { code, type: "FIXED", value: 5000, minSpend: 25000, startAt: new Date(Date.now() - 1000),
    endAt: new Date(Date.now() + 3600000), isActive: true, customerId: lan.id } as const;
  await savePromotion(store.id, offer);
  expect(await invoke("owner", "get_applicable_promotions", { items, customerId: lan.id })).toMatchObject({ promotions: [{ code, discount: 5000 }] });
  expect(await invoke("owner", "get_applicable_promotions", { items, customerId: other.id })).toMatchObject({ promotions: [] });
  expect(await invoke("owner", "calculate_cart", { items, customerId: lan.id, promotionCode: code })).toMatchObject({ total: 27000 });
  const { order } = await invoke("owner", "create_draft_order", { items, customerId: lan.id, promotionCode: code }) as { order: Order };
  const nonce = await issueApprovalNonce(owner, order.id, order.version);
  process.env.PAYMENT_MODE = "mock";
  process.env.PAYMENT_WEBHOOK_SECRET = "agent-promotion-integration-only";
  await savePromotion(store.id, { ...offer, customerId: other.id });
  await expect(confirmDraft(owner, order.id, order.version, nonce.approval_nonce)).rejects.toMatchObject({ status: 409 });
  await savePromotion(store.id, offer);
  await expect(confirmDraft(owner, order.id, order.version, nonce.approval_nonce)).resolves.toMatchObject({ status: "PAYMENT_PENDING", total: 27000 });
});

it("holds approval when a topping sells out and preserves the per-cup snapshot when approved", async () => {
  const { db } = await import("../../src/server/db");
  const { products, users } = await import("../../src/server/schema");
  const { confirmDraft, issueApprovalNonce } = await import("../../src/server/payment/approval");
  const [owner] = await db.select().from(users).where(eq(users.email, "owner@quanha.local"));
  const [tea] = await db.select().from(products).where(eq(products.sku, "TS01"));
  expect(await invoke("second", "get_product_options", { productId: tea.id })).toMatchObject({
    includedToppings: ["Trân châu đen"],
    toppings: expect.arrayContaining([{ code: "pudding", label: "Pudding", extra: 7000, kcal: 45, available: true }]),
  });
  const combos = await invoke("second", "recommend_combos", { budget: 42000, drinks: 1, snacks: 0, drinkToppings: ["pudding"] });
  expect(combos).toMatchObject({ combos: [{ total: 42000, items: [{ toppings: ["pudding"] }] }] });
  const items = [{ productId: tea.id, quantity: 1, options: { size: "m", sugar: "less" } },
    { productId: tea.id, quantity: 1, options: { size: "l", ice: "none" }, toppings: ["pudding"] }];
  const { order } = await invoke("owner", "create_draft_order", { items }) as { order: Order };
  const nonce = await issueApprovalNonce(owner, order.id, order.version);
  process.env.PAYMENT_MODE = "mock";
  process.env.PAYMENT_WEBHOOK_SECRET = "isolated-autosell-agent-topping-integration";
  try {
    await db.update(products).set({ toppings: tea.toppings.map(topping =>
      topping.code === "pudding" ? { ...topping, available: false } : topping) }).where(eq(products.id, tea.id));
    await expect(confirmDraft(owner, order.id, order.version, nonce.approval_nonce)).rejects.toMatchObject({ status: 409, message: expect.stringContaining("Pudding") });
  } finally {
    await db.update(products).set({ toppings: tea.toppings }).where(eq(products.id, tea.id));
  }
  const approved = await confirmDraft(owner, order.id, order.version, nonce.approval_nonce);
  expect(approved).toMatchObject({ status: "PAYMENT_PENDING", total: 82000, items: [
    { unitPrice: 35000 },
    { unitPrice: 47000, toppingDetails: [{ code: "pudding", label: "Pudding", extra: 7000 }] },
  ] });
  expect(approved.items[0].toppingDetails).toBeUndefined();
});

it("filters by calories after topping and separates incomplete nutrition from pricing", async () => {
  const filters = { category: "Trà trái cây", options: { sugar: "less" }, toppings: ["thach-dua"], maxPrice: 39999, maxKcal: 149 };
  const request = { filters, inStock: true };
  const result = await invoke("second", "search_products", request) as { products: { id: string }[] };
  expect(result).toMatchObject({ products: [{ sku: "TC01", price: 37000, estimate: { kcal: 145, source: "demo" } }] });
  expect(await invoke("second", "search_products", { ...request, filters: { ...filters, maxKcal: 144 } })).toMatchObject({ products: [] });
  const options = await invoke("second", "get_product_options", { productId: result.products[0].id });
  expect(options).toMatchObject({ defaultNutrition: { kcal: 135, source: "demo" } });
  const meal = [{ productId: result.products[0].id, quantity: 1, options: { sugar: "less" }, toppings: ["thach-dua"] }];
  expect(await invoke("second", "calculate_cart", { items: meal })).toMatchObject({
    total: 37000, nutrition: { total: { kcal: 145, source: "demo" } },
  });
  const { products } = await invoke("second", "search_products", { query: "trà sữa ô long" }) as { products: { id: string }[] };
  const partial = await invoke("second", "calculate_cart", { items: [...meal, { productId: products[0].id, quantity: 1, options: {} }] });
  expect(partial).toMatchObject({ total: 75000, nutrition: { lines: [{ kcal: 145, source: "demo" }, undefined], total: undefined } });
});

it("explains calories per ingredient and keeps portion weights from customers", async () => {
  const { products } = await invoke("second", "search_products", { query: "trà đào" }) as { products: { id: string }[] };
  const request = { productId: products[0].id, options: { size: "m", sugar: "less" }, toppings: ["thach-dua"] };
  const customer = await invoke("second", "get_nutrition_breakdown", request) as { ingredients: object[] };
  expect(customer).toMatchObject({ kcal: 145, source: "demo", toppings: [{ label: "Thạch dừa", kcal: 30 }],
    ingredients: [{ name: "Syrup đào", kcal: 75 }, { name: "Đào miếng", kcal: 20 }, { name: "Syrup đường", kcal: 20 }] });
  expect(customer.ingredients.every(line => !("grams" in line))).toBe(true);
  expect(await invoke("staff", "get_nutrition_breakdown", request)).toMatchObject({ ingredients: [{ grams: 30 }, { grams: 40 }, { grams: 10 }] });
  await expect(invoke("second", "get_nutrition_breakdown", { ...request, options: { size: "xl" } })).rejects.toMatchObject({ status: 422 });
});

it("derives kcal for a new product from its recipe and follows ingredient edits without retyping", async () => {
  const { catalog, saveIngredient, saveProduct, storeBySlug } = await import("../../src/server/catalog");
  const store = await storeBySlug("quan-ha");
  await saveIngredient(store.id, { code: "test-sua", name: "Sữa thử", kcalPer100: 60, source: "recipe" });
  const sizes = { code: "size" as const, choices: [{ code: "m", label: "Size M", extra: 0 }, { code: "l", label: "Size L", extra: 5000 }] };
  const input = { sku: "TEST-RECIPE", name: "Món thử công thức", description: "", category: "Trà sữa" as const, price: 30000, active: true, image: "",
    groups: [sizes], recipe: { lines: [{ ingredient: "test-sua", grams: { m: 200, l: 300 } }] } };
  await saveProduct(store.id, input);
  const profiles = async () => (await catalog(store.id, { includeHidden: true })).find(item => item.sku === "TEST-RECIPE")!.nutrition!.profiles;
  expect(await profiles()).toEqual([{ size: "m", sugar: undefined, kcal: 120 }, { size: "l", sugar: undefined, kcal: 180 }]);
  await saveIngredient(store.id, { code: "test-sua", name: "Sữa thử", kcalPer100: 100, source: "recipe" });
  expect((await profiles()).map(row => row.kcal)).toEqual([200, 300]);
  expect((await catalog(store.id)).find(item => item.sku === "TEST-RECIPE")!.recipe).toBeUndefined();
  await expect(saveProduct(store.id, { ...input, sku: "TEST-RECIPE-2", recipe: { lines: [{ ingredient: "khong-co", grams: { m: 1, l: 1 } }] } }))
    .rejects.toMatchObject({ status: 422 });
});

it("proposes stock changes and new products for the owner without writing anything", async () => {
  const { db } = await import("../../src/server/db");
  const { inventory, products } = await import("../../src/server/schema");
  const stockOf = async (id: string) => (await db.select({ stock: inventory.stock }).from(inventory).where(eq(inventory.productId, id)))[0].stock;
  const [flan] = (await invoke("owner", "search_products", { query: "flan" }) as { products: { id: string; name: string; stock: number }[] }).products;
  const before = await stockOf(flan.id);
  expect(await invoke("owner", "propose_stock_change", { productId: flan.id, delta: 10 })).toMatchObject({
    proposal: { kind: "STOCK", productId: flan.id, stock: before, delta: 10 } });
  expect(await invoke("owner", "propose_stock_change", { productId: flan.id, setTo: before + 4 })).toMatchObject({ proposal: { delta: 4 } });
  await expect(invoke("owner", "propose_stock_change", { productId: flan.id, setTo: before })).rejects.toMatchObject({ status: 422 });
  await expect(invoke("owner", "propose_stock_change", { productId: flan.id, delta: -(before + 1) })).rejects.toMatchObject({ status: 422 });
  await expect(invoke("owner", "propose_stock_change", { productId: flan.id, delta: 1, setTo: 5 })).rejects.toThrow();
  expect(await stockOf(flan.id)).toBe(before);

  const catalogSize = (await db.select({ id: products.id }).from(products)).length;
  const { proposal } = await invoke("owner", "propose_new_product", { name: "Trà vải thử", category: "Trà trái cây", price: 35000, initialStock: 12 }) as
    { proposal: { kind: string; sku: string; initialStock: number; payload: { groups: { code: string }[]; active: boolean } } };
  expect(proposal).toMatchObject({ kind: "PRODUCT", initialStock: 12, payload: { active: true } });
  expect(proposal.payload.groups.map(group => group.code)).toEqual(["sugar", "ice"]);
  expect(proposal.sku).toMatch(/^AI-[0-9A-F]{6}$/);
  expect((await invoke("owner", "propose_new_product", { name: "Bánh flan", category: "Bánh ngọt", price: 20000 }).catch((error: unknown) => error)))
    .toMatchObject({ status: 409 });
  expect((await db.select({ id: products.id }).from(products)).length).toBe(catalogSize);

  await expect(invoke("staff", "propose_stock_change", { productId: flan.id, delta: 5 })).rejects.toThrow("Tool is not allowed");
  await expect(invoke("staff", "propose_new_product", { name: "Trà vải thử", category: "Trà trái cây", price: 35000 })).rejects.toThrow("Tool is not allowed");
  await expect(invoke("first", "propose_stock_change", { productId: flan.id, delta: 5 })).rejects.toThrow("Tool is not allowed");
});

it("keeps several chat sessions per actor and sends the model only what the summary has not covered", async () => {
  const { db } = await import("../../src/server/db");
  const { conversations, guestSessions, messages, stores } = await import("../../src/server/schema");
  const { conversationMessages, findConversation, getChatState, startRun } = await import("../../src/server/agent/conversations");
  const [store] = await db.select().from(stores).where(eq(stores.slug, "quan-ha"));
  const hash = randomUUID(), other = randomUUID();
  await db.insert(guestSessions).values([hash, other].map(value => ({ hash: value, expires: new Date(Date.now() + 3600000) })));
  const actor = { kind: "CUSTOMER", storeId: store.id, slug: store.slug, guestHash: hash } as const;

  const first = await findConversation(actor, true);
  await startRun(actor, first!.id, randomUUID(), "test-only", "Câu hỏi đầu tiên của phiên một", 1000000);
  const second = await findConversation(actor, true, { fresh: true });
  expect(second!.id).not.toBe(first!.id);
  await startRun(actor, second!.id, randomUUID(), "test-only", "Phiên hai bắt đầu ở đây", 1000000);

  expect((await findConversation(actor, true))!.id).toBe(second!.id);
  expect((await findConversation(actor, false, { id: first!.id }))!.id).toBe(first!.id);
  const state = await getChatState(actor);
  expect(state).toMatchObject({ conversationId: second!.id, messages: [{ content: "Phiên hai bắt đầu ở đây" }] });
  expect(state.sessions.map(row => row.title)).toEqual(["Phiên hai bắt đầu ở đây", "Câu hỏi đầu tiên của phiên một"]);
  expect((await getChatState(actor, first!.id)).messages[0].content).toBe("Câu hỏi đầu tiên của phiên một");

  // A conversation from before sessions existed has no title but must stay reachable.
  const [legacy] = await db.insert(conversations).values({ storeId: store.id, channel: "CUSTOMER", guestHash: hash,
    updatedAt: new Date(Date.now() - 86400000) }).returning();
  await db.insert(messages).values({ conversationId: legacy.id, role: "USER", content: "Cuộc trò chuyện từ trước khi có phiên" });
  expect((await getChatState(actor)).sessions.map(row => row.title)).toEqual(["Phiên hai bắt đầu ở đây", "Câu hỏi đầu tiên của phiên một", "Cuộc trò chuyện từ trước khi có phiên"]);
  expect((await getChatState(actor, legacy.id)).messages[0].content).toBe("Cuộc trò chuyện từ trước khi có phiên");

  const stranger = { ...actor, guestHash: other } as const;
  await expect(findConversation(stranger, false, { id: first!.id })).rejects.toMatchObject({ status: 404 });
  expect((await getChatState(stranger)).sessions).toEqual([]);

  const [kept] = await db.insert(messages).values({ conversationId: second!.id, role: "ASSISTANT", content: "Trả lời sau tóm tắt" }).returning();
  await db.update(conversations).set({ summary: "- Khách hỏi về phiên hai", summaryUntil: sql`(select created_at from messages where id = ${kept.id})` })
    .where(eq(conversations.id, second!.id));
  await db.insert(messages).values({ conversationId: second!.id, role: "USER", content: "Tin mới hơn" });
  expect((await conversationMessages(second!.id, 20, true)).map(row => row.content)).toEqual(["Tin mới hơn"]);
  expect((await conversationMessages(second!.id, 20)).map(row => row.content)).toHaveLength(3);
});
