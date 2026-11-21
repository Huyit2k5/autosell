import { sql } from "drizzle-orm";
import { boolean, check, index, integer, jsonb, pgEnum, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import type { Options } from "../lib/domain";

const created = () => timestamp("created_at", { withTimezone: true }).defaultNow().notNull();
export const role = pgEnum("seller_role", ["OWNER", "STAFF"]);
export const status = pgEnum("order_status", ["PENDING_CONFIRMATION", "CONFIRMED", "PREPARING", "READY", "COMPLETED", "CANCELLED"]);

export const stores = pgTable("stores", {
  id: uuid().defaultRandom().primaryKey(),
  slug: text().notNull().unique(),
  name: text().notNull(),
  address: text().notNull(),
  hours: text().notNull(),
  accepting: boolean().default(true).notNull(),
});
export const users = pgTable("users", {
  id: uuid().defaultRandom().primaryKey(),
  storeId: uuid("store_id").notNull().references(() => stores.id),
  email: text().notNull().unique(),
  name: text().notNull(),
  role: role().notNull(),
  passwordHash: text("password_hash").notNull(),
});
export const sellerSessions = pgTable("seller_sessions", {
  hash: text().primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id),
  expires: timestamp({ withTimezone: true }).notNull(),
});
export const guestSessions = pgTable("guest_sessions", {
  hash: text().primaryKey(),
  expires: timestamp({ withTimezone: true }).notNull(),
});
export const rateLimits = pgTable("rate_limits", {
  key: text().primaryKey(),
  count: integer().notNull(),
  until: timestamp({ withTimezone: true }).notNull(),
});
export const products = pgTable("products", {
  id: uuid().defaultRandom().primaryKey(),
  storeId: uuid("store_id").notNull().references(() => stores.id),
  sku: text().notNull(),
  name: text().notNull(),
  description: text().default("").notNull(),
  category: text().notNull(),
  image: text().default("").notNull(),
  price: integer().notNull(),
  active: boolean().default(true).notNull(),
}, t => [unique().on(t.storeId, t.sku), check("product_price_nonnegative", sql`${t.price} >= 0`)]);
export const inventory = pgTable("inventory", {
  productId: uuid("product_id").primaryKey().references(() => products.id),
  stock: integer().default(0).notNull(),
}, t => [check("inventory_stock_nonnegative", sql`${t.stock} >= 0`)]);
export const optionGroups = pgTable("product_option_groups", {
  id: uuid().defaultRandom().primaryKey(),
  productId: uuid("product_id").notNull().references(() => products.id),
  code: text().notNull(),
}, t => [unique().on(t.productId, t.code)]);
export const productOptions = pgTable("product_options", {
  id: uuid().defaultRandom().primaryKey(),
  groupId: uuid("group_id").notNull().references(() => optionGroups.id, { onDelete: "cascade" }),
  code: text().notNull(),
  label: text().notNull(),
  extra: integer().default(0).notNull(),
  position: integer().notNull(),
}, t => [unique().on(t.groupId, t.code), check("option_extra_nonnegative", sql`${t.extra} >= 0`)]);
export const orders = pgTable("orders", {
  id: uuid().defaultRandom().primaryKey(),
  storeId: uuid("store_id").notNull().references(() => stores.id),
  guestHash: text("guest_hash").notNull().references(() => guestSessions.hash),
  code: text().notNull(),
  requestKey: uuid("request_key").notNull(),
  requestHash: text("request_hash").notNull(),
  customerName: text("customer_name").notNull(),
  note: text().default("").notNull(),
  status: status().default("PENDING_CONFIRMATION").notNull(),
  total: integer().notNull(),
  version: integer().default(1).notNull(),
  reason: text(),
  createdAt: created(),
}, t => [unique().on(t.storeId, t.code), unique().on(t.guestHash, t.requestKey),
  index().on(t.storeId, t.status, t.createdAt), check("order_total_nonnegative", sql`${t.total} >= 0`)]);
export const orderItems = pgTable("order_items", {
  id: uuid().defaultRandom().primaryKey(),
  position: integer().notNull(),
  orderId: uuid("order_id").notNull().references(() => orders.id),
  productId: uuid("product_id").notNull().references(() => products.id),
  name: text().notNull(),
  quantity: integer().notNull(),
  options: jsonb().$type<Options>().notNull(),
  labels: jsonb().$type<string[]>().notNull(),
  unitPrice: integer("unit_price").notNull(),
  total: integer().notNull(),
}, t => [unique().on(t.orderId, t.position), check("order_item_positive_quantity", sql`${t.quantity} > 0`)]);
export const orderEvents = pgTable("order_events", {
  id: uuid().defaultRandom().primaryKey(),
  orderId: uuid("order_id").notNull().references(() => orders.id),
  actorId: uuid("actor_id").references(() => users.id),
  status: status().notNull(),
  version: integer().notNull(),
  reason: text(),
  createdAt: created(),
}, t => [unique().on(t.orderId, t.version)]);
export const inventoryMovements = pgTable("inventory_movements", {
  id: uuid().defaultRandom().primaryKey(),
  productId: uuid("product_id").notNull().references(() => products.id),
  orderId: uuid("order_id").references(() => orders.id),
  actorId: uuid("actor_id").notNull().references(() => users.id),
  kind: text().notNull(),
  delta: integer().notNull(),
  reason: text(),
  requestKey: uuid("request_key").unique(),
  createdAt: created(),
}, t => [unique().on(t.orderId, t.productId, t.kind)]);
export const payments = pgTable("payments", {
  orderId: uuid("order_id").primaryKey().references(() => orders.id),
  actorId: uuid("actor_id").notNull().references(() => users.id),
  amount: integer().notNull(),
  method: text().default("CASH").notNull(),
  paidAt: timestamp("paid_at", { withTimezone: true }).defaultNow().notNull(),
}, t => [index().on(t.paidAt), check("payment_amount_nonnegative", sql`${t.amount} >= 0`)]);
