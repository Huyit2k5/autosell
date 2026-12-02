import { randomUUID } from "node:crypto";
import { afterAll, expect, it } from "vitest";
import { eq } from "drizzle-orm";

const url = process.env.TEST_DATABASE_URL;
if (!url) throw new Error("Set TEST_DATABASE_URL to a migrated, seeded test database.");
process.env.DATABASE_URL = url;

afterAll(async () => { await (await import("../../src/server/db")).closeDatabase(); });

it("remembers what a signed-in customer usually orders, across devices, and keeps guests anonymous", async () => {
  const { db } = await import("../../src/server/db");
  const { guestSessions, stores } = await import("../../src/server/schema");
  const { catalog } = await import("../../src/server/catalog");
  const { placeOrder, quoteCart } = await import("../../src/server/orders");
  const { accountNote, accountOf, registerAccount, signInAccount, usualDrinks } = await import("../../src/server/accounts");
  const [store] = await db.select().from(stores).where(eq(stores.slug, "quan-ha"));
  const products = await catalog(store.id);
  const tea = products.find(product => product.sku === "TS01")!, cake = products.find(product => product.sku === "BK01")!;

  const phone = randomUUID();
  await db.insert(guestSessions).values({ hash: phone, expires: new Date(Date.now() + 3600000) });
  const email = `khach-${randomUUID().slice(0, 8)}@example.com`;
  const registered = await registerAccount(store.id, { name: "Lan", email: email.toUpperCase(), password: "mat-khau-dai-du" }, phone);
  expect(registered.session).toEqual({ hash: phone, newToken: undefined });
  expect(await accountOf(store.id, phone)).toMatchObject({ name: "Lan", email });
  await expect(registerAccount(store.id, { name: "Khác", email, password: "mat-khau-dai-du" })).rejects.toMatchObject({ status: 409 });
  expect(await accountNote(store.id, randomUUID())).toBe("");
  expect(await accountNote(store.id, phone)).toContain("chưa có lịch sử đơn");

  const order = async (items: { productId: string; quantity: number; options: Record<string, string> }[]) => {
    const quote = await quoteCart(store.slug, items, undefined, { guestHash: phone, customerName: "Lan" });
    return placeOrder(store.slug, phone, { items, customerName: "Lan", note: "", requestKey: randomUUID(), quote: quote.quote });
  };
  await order([{ productId: tea.id, quantity: 2, options: { sugar: "less" } }]);
  await order([{ productId: tea.id, quantity: 1, options: { sugar: "less" } }, { productId: cake.id, quantity: 1, options: {} }]);
  await order([{ productId: tea.id, quantity: 1, options: {} }]);

  const usuals = await usualDrinks(store.id, registered.account.id);
  expect(usuals).toMatchObject([{ productId: tea.id, times: 4, item: { productId: tea.id, options: { sugar: "less" } } }, { productId: cake.id, times: 1 }]);

  await expect(signInAccount(store.id, { email, password: "sai-mat-khau" })).rejects.toMatchObject({ status: 401 });
  const laptop = await signInAccount(store.id, { email: email.toUpperCase(), password: "mat-khau-dai-du" });
  expect(laptop.session.newToken).toBeTruthy();
  expect(laptop.session.hash).not.toBe(phone);
  expect(await usualDrinks(store.id, laptop.account.id)).toMatchObject([{ productId: tea.id }, { productId: cake.id }]);
  const note = await accountNote(store.id, laptop.session.hash);
  expect(note).toContain("Lan");
  expect(note).toContain(tea.name);
});

it("saves, caps, scopes and deletes the preferences the agent remembers", async () => {
  const { db } = await import("../../src/server/db");
  const { stores } = await import("../../src/server/schema");
  const { createTools } = await import("../../src/server/agent/tools");
  const { accountNote, listNotes, deleteNote, MAX_NOTES, registerAccount } = await import("../../src/server/accounts");
  const [store] = await db.select().from(stores).where(eq(stores.slug, "quan-ha"));
  const base = { slug: store.slug, storeId: store.id, kind: "CUSTOMER" } as const;
  const remember = (guestHash: string, note: string) => {
    const tools = createTools({ ...base, guestHash }, randomUUID(), randomUUID(), async (_name, _id, _input, run) => run());
    return tools.remember_preference.execute!({ note }, { toolCallId: randomUUID(), messages: [] });
  };
  const register = async (name: string) => {
    const hash = randomUUID();
    await db.insert((await import("../../src/server/schema")).guestSessions).values({ hash, expires: new Date(Date.now() + 3600000) });
    return { hash, ...(await registerAccount(store.id, { name, email: `${randomUUID()}@example.com`, password: "mat-khau-dai-du" }, hash)).account };
  };

  await expect(remember(randomUUID(), "Không uống đồ có sữa")).rejects.toMatchObject({ status: 403 });
  const lan = await register("Lan"), minh = await register("Minh");
  expect(await remember(lan.hash, "  Không uống   đồ có sữa ")).toEqual({ saved: "Không uống đồ có sữa", removed: [] });
  await remember(lan.hash, "Không uống đồ có sữa");
  await remember(minh.hash, "Thích vị đào");
  const [mine] = await listNotes(lan.id);
  expect(await listNotes(lan.id)).toHaveLength(1);
  expect(await accountNote(store.id, lan.hash)).toContain(`- ${mine.id}: Không uống đồ có sữa`);
  expect(await accountNote(store.id, lan.hash)).not.toContain("Thích vị đào");
  await expect(deleteNote(minh.id, mine.id)).rejects.toMatchObject({ status: 404 });


  const hoa = await register("Hoa");
  const replace = (guestHash: string, note: string, replaces: string[]) => createTools({ ...base, guestHash }, randomUUID(), randomUUID(), async (_name, _id, _input, run) => run())
    .remember_preference.execute!({ note, replaces }, { toolCallId: randomUUID(), messages: [] });
  await remember(hoa.hash, "Thích nhiều đường");
  await remember(hoa.hash, "Thích trà đào");
  const [sweet, peach] = await listNotes(hoa.id);
  // Contradicting notes go in the same save; ids from another account or made up remove nothing.
  expect(await replace(hoa.hash, "Ăn kiêng, ít đường", [sweet.id, mine.id, randomUUID()])).toEqual({ saved: "Ăn kiêng, ít đường", removed: ["Thích nhiều đường"] });
  expect((await listNotes(hoa.id)).map(item => item.note)).toEqual([peach.note, "Ăn kiêng, ít đường"]);
  expect((await listNotes(lan.id)).map(item => item.id)).toContain(mine.id);
  await remember(hoa.hash, "Thích nhiều đường");
  for (let index = 3; index < MAX_NOTES; index++) await remember(hoa.hash, `Ghi nhớ số ${index}`);
  const [stale] = (await listNotes(hoa.id)).filter(item => item.note === "Thích nhiều đường");
  await expect(remember(hoa.hash, "Ghi nhớ thừa")).rejects.toMatchObject({ status: 409 });
  await replace(hoa.hash, "Ghi nhớ thừa", [stale.id]); // Freed room counts, so a full list can still swap a note.
  expect(await listNotes(hoa.id)).toHaveLength(MAX_NOTES);
  const listOrders = (guestHash: string) => createTools({ ...base, guestHash }, randomUUID(), randomUUID(), async (_name, _id, _input, run) => run())
    .list_my_orders.execute!({}, { toolCallId: randomUUID(), messages: [] }) as Promise<{ orders: { code: string; items: { name: string }[] }[] }>;
  await expect(listOrders(randomUUID())).rejects.toMatchObject({ status: 403 });
  expect((await listOrders(minh.hash)).orders).toEqual([]);
  const { orders } = await import("../../src/server/schema");
  const [first] = await db.insert(orders).values({ storeId: store.id, guestHash: lan.hash, code: `QH-${randomUUID().slice(0, 10).toUpperCase()}`,
    requestKey: randomUUID(), requestHash: "x", customerName: "Lan", total: 0 }).returning();
  const listed = (await listOrders(lan.hash)).orders;
  expect(listed.map(order => order.code)).toEqual([first.code]);
  expect((await listOrders(minh.hash)).orders).toEqual([]);

  for (let index = 1; index < MAX_NOTES; index++) await remember(lan.hash, `Ghi nhớ số ${index}`);
  await expect(remember(lan.hash, "Ghi nhớ thừa")).rejects.toMatchObject({ status: 409 });
  await deleteNote(lan.id, mine.id);
  expect(await listNotes(lan.id)).toHaveLength(MAX_NOTES - 1);
});
