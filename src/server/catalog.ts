import { and, asc, eq, inArray } from "drizzle-orm";
import type { z } from "zod";
import { defaultChoice, type Ingredient, type Product, type StoreSettingsData } from "../lib/domain";
import { withDerivedNutrition } from "../lib/nutrition";
import { db, type Database, type Transaction } from "./db";
import { AppError } from "./errors";
import { ingredients, inventory, inventoryMovements, optionGroups, productOptions, products, stores } from "./schema";
import type { faqTopic, ingredientInput, productInput, settings } from "./validation";

export async function storeBySlug(slug: string, source: Database = db) {
  const [store] = await source.select().from(stores).where(eq(stores.slug, slug));
  if (!store) throw new AppError(404, "Không tìm thấy cửa hàng.");
  return store;
}

export function publicStore({ slug, name, address, hours, accepting }: typeof stores.$inferSelect) {
  return { slug, name, address, hours, accepting };
}

export async function ingredientList(storeId: string, source: Database = db): Promise<Ingredient[]> {
  return source.select({ code: ingredients.code, name: ingredients.name, kcalPer100: ingredients.kcalPer100, source: ingredients.source })
    .from(ingredients).where(eq(ingredients.storeId, storeId)).orderBy(asc(ingredients.name));
}

export async function saveIngredient(storeId: string, input: z.infer<typeof ingredientInput>) {
  await db.insert(ingredients).values({ ...input, storeId })
    .onConflictDoUpdate({ target: [ingredients.storeId, ingredients.code], set: { name: input.name, kcalPer100: input.kcalPer100, source: input.source } });
  return input;
}

// Recipes stay out of the public menu; recipe: true (or includeHidden for sellers) keeps them.
export async function catalog(storeId: string, config: { includeHidden?: boolean; ids?: string[]; recipe?: boolean } = {}, source: Database = db): Promise<Product[]> {
  const rows = await source.select({ product: products, stock: inventory.stock })
    .from(products).innerJoin(inventory, eq(products.id, inventory.productId))
    .where(and(eq(products.storeId, storeId), config.includeHidden ? undefined : eq(products.active, true),
      config.ids ? inArray(products.id, config.ids) : undefined))
    .orderBy(asc(products.sku));
  if (!rows.length) return [];
  const choices = await source.select({ group: optionGroups, choice: productOptions }).from(optionGroups)
    .innerJoin(productOptions, eq(optionGroups.id, productOptions.groupId))
    .where(inArray(optionGroups.productId, rows.map(row => row.product.id)))
    .orderBy(asc(optionGroups.code), asc(productOptions.position));
  const groupsByProduct = new Map<string, Map<string, Product["groups"][number]>>();
  for (const { group, choice } of choices) {
    const groups = groupsByProduct.get(group.productId) ?? new Map();
    const current = groups.get(group.id) ?? { code: group.code as Product["groups"][number]["code"],
      defaultChoice: group.defaultChoice ?? undefined, choices: [] };
    current.choices.push({ code: choice.code, label: choice.label, extra: choice.extra });
    groups.set(group.id, current);
    groupsByProduct.set(group.productId, groups);
  }
  const known = new Map((await ingredientList(storeId, source)).map(row => [row.code, row]));
  return rows.map(({ product: { storeId: _, ...product }, stock }) => {
    const item = withDerivedNutrition({
      ...product, stock, groups: Array.from(groupsByProduct.get(product.id)?.values() ?? [])
        .sort((a, b) => ["size", "sugar", "ice"].indexOf(a.code) - ["size", "sugar", "ice"].indexOf(b.code)),
    }, known);
    return config.includeHidden || config.recipe ? item : { ...item, recipe: undefined };
  });
}

export async function replaceGroups(tx: Transaction, productId: string, groups: Product["groups"]) {
  await tx.delete(optionGroups).where(eq(optionGroups.productId, productId));
  for (const group of groups) {
    const [{ id }] = await tx.insert(optionGroups).values({ productId, code: group.code, defaultChoice: defaultChoice(group).code }).returning({ id: optionGroups.id });
    await tx.insert(productOptions).values(group.choices.map((choice, position) => ({ ...choice, groupId: id, position })));
  }
}

export async function saveProduct(storeId: string, input: z.infer<typeof productInput>, id?: string) {
  try {
    return await db.transaction(async tx => {
      const { groups, ...product } = input;
      const used = new Set([...input.recipe?.lines.map(line => line.ingredient) ?? [], ...input.toppings?.flatMap(topping => topping.ingredient ?? []) ?? []]);
      if (used.size) {
        const found = new Set((await tx.select({ code: ingredients.code }).from(ingredients)
          .where(and(eq(ingredients.storeId, storeId), inArray(ingredients.code, [...used])))).map(row => row.code));
        const missing = [...used].find(code => !found.has(code));
        if (missing) throw new AppError(422, `Nguyên liệu "${missing}" chưa có trong danh sách nguyên liệu.`);
      }
      const [row] = id ? await tx.update(products).set(product)
        .where(and(eq(products.id, id), eq(products.storeId, storeId))).returning({ id: products.id })
        : await tx.insert(products).values({ ...product, storeId }).returning({ id: products.id });
      if (!row) throw new AppError(404, "Không tìm thấy món.");
      if (!id) await tx.insert(inventory).values({ productId: row.id });
      await replaceGroups(tx, row.id, groups);
      return row;
    });
  } catch (error) {
    if ((error as { cause?: { code?: string } }).cause?.code === "23505") throw new AppError(409, "Mã SKU đã tồn tại.");
    throw error;
  }
}

export async function setToppingAvailability(storeId: string, id: string, code: string, available: boolean) {
  return db.transaction(async tx => {
    const scope = and(eq(products.id, id), eq(products.storeId, storeId));
    const [item] = await tx.select({ toppings: products.toppings }).from(products).where(scope).for("update");
    if (!item?.toppings.some(topping => topping.code === code)) throw new AppError(404, "Không tìm thấy topping của món.");
    const toppings = item.toppings.map(topping => topping.code === code ? { ...topping, available } : topping);
    await tx.update(products).set({ toppings }).where(scope);
    return { available };
  });
}

export async function adjustStock(storeId: string, actorId: string, id: string, delta: number, reason: string, requestKey: string) {
  return db.transaction(async tx => {
    const [row] = await tx.select({ stock: inventory.stock }).from(inventory).innerJoin(products, eq(inventory.productId, products.id))
      .where(and(eq(products.id, id), eq(products.storeId, storeId))).for("update", { of: inventory });
    if (!row) throw new AppError(404, "Không tìm thấy món.");
    const [previous] = await tx.select().from(inventoryMovements).where(eq(inventoryMovements.requestKey, requestKey));
    if (previous) {
      if (previous.productId !== id || previous.actorId !== actorId || previous.delta !== delta || previous.reason !== reason) {
        throw new AppError(409, "Mã yêu cầu điều chỉnh đã được dùng.");
      }
      return { stock: row.stock };
    }
    const stock = row.stock + delta;
    if (stock < 0 || stock > 100000) throw new AppError(422, "Tồn sau điều chỉnh phải từ 0 đến 100.000 ly.");
    const [movement] = await tx.insert(inventoryMovements).values({ productId: id, actorId, kind: "ADJUST", delta, reason, requestKey })
      .onConflictDoNothing({ target: inventoryMovements.requestKey }).returning({ id: inventoryMovements.id });
    if (!movement) throw new AppError(409, "Mã yêu cầu điều chỉnh đã được dùng.");
    await tx.update(inventory).set({ stock }).where(eq(inventory.productId, id));
    return { stock };
  });
}

export async function storeForSeller(id: string): Promise<StoreSettingsData> {
  const [store] = await db.select().from(stores).where(eq(stores.id, id));
  if (!store) throw new AppError(404, "Không tìm thấy cửa hàng.");
  return { ...publicStore(store), deliveryPolicy: store.deliveryPolicy, returnsPolicy: store.returnsPolicy, autoConfirmMax: store.autoConfirmMax };
}

export async function storeFaq(storeId: string, topic: z.infer<typeof faqTopic>) {
  const store = await storeForSeller(storeId);
  const answers = {
    PICKUP: `Nhận tại quầy ${store.address}. Giờ tham khảo ${store.hours}.`,
    HOURS: store.hours,
    DELIVERY: store.deliveryPolicy ?? "Trang đặt món hiện hỗ trợ nhận tại quầy.",
    RETURNS: store.returnsPolicy,
    PAYMENT: process.env.PAYMENT_MODE === "mock"
      ? "Đơn từ giỏ hàng thanh toán tiền mặt khi nhận đồ. Đơn qua trợ lý dùng QR mô phỏng sau khi quán xác nhận."
      : "Đơn từ giỏ hàng thanh toán tiền mặt khi nhận đồ.",
  };
  return { topic, answer: answers[topic] };
}

export async function updateStore(id: string, input: z.infer<typeof settings>) {
  const [store] = await db.update(stores).set(input).where(eq(stores.id, id)).returning();
  if (!store) throw new AppError(404, "Không tìm thấy cửa hàng.");
  return { ...publicStore(store), deliveryPolicy: store.deliveryPolicy, returnsPolicy: store.returnsPolicy, autoConfirmMax: store.autoConfirmMax };
}
