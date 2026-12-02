import { sql } from "drizzle-orm";
import { boolean, check, foreignKey, index, integer, jsonb, pgEnum, pgTable, text, timestamp, unique, uniqueIndex, uuid, type AnyPgColumn } from "drizzle-orm/pg-core";
import { MAX_TOPPINGS, type NutritionSource, type Options, type ProductNutrition, type ProductRecipe, type Topping, type ToppingPrice } from "../lib/domain";
import type { DraftQuote } from "./drafts";

const created = () => timestamp("created_at", { withTimezone: true }).defaultNow().notNull();
export const role = pgEnum("seller_role", ["OWNER", "STAFF"]);
export const status = pgEnum("order_status", ["PENDING_CONFIRMATION", "CONFIRMED", "PREPARING", "READY", "COMPLETED", "CANCELLED", "PAYMENT_PENDING", "PAYMENT_FAILED", "PAID", "CUSTOMER_DRAFT"]);
export const channel = pgEnum("conversation_channel", ["CUSTOMER", "SELLER"]);
export const messageRole = pgEnum("chat_message_role", ["USER", "ASSISTANT"]);
export const orderSource = pgEnum("order_source", ["MENU", "CUSTOMER_CHAT", "SELLER_CHAT"]);
export const promotionType = pgEnum("promotion_type", ["FIXED", "PERCENT"]);
export const paymentStatus = pgEnum("payment_status", ["PENDING", "PAID", "FAILED"]);

export const stores = pgTable("stores", {
  id: uuid().defaultRandom().primaryKey(),
  slug: text().notNull().unique(),
  name: text().notNull(),
  address: text().notNull(),
  hours: text().notNull(),
  accepting: boolean().default(true).notNull(),
  deliveryPolicy: text("delivery_policy"),
  returnsPolicy: text("returns_policy"),
  // Menu orders up to this total (VND) from returning customers are confirmed by code, not by staff. Null turns it off.
  autoConfirmMax: integer("auto_confirm_max"),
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
export const customerAccounts = pgTable("customer_accounts", {
  id: uuid().defaultRandom().primaryKey(),
  storeId: uuid("store_id").notNull().references(() => stores.id),
  email: text().notNull(),
  name: text().notNull(),
  passwordHash: text("password_hash").notNull(),
  createdAt: created(),
}, t => [unique().on(t.storeId, t.email)]);
export const customerNotes = pgTable("customer_notes", {
  id: uuid().defaultRandom().primaryKey(),
  accountId: uuid("account_id").notNull().references(() => customerAccounts.id, { onDelete: "cascade" }),
  note: text().notNull(),
  createdAt: created(),
}, t => [unique().on(t.accountId, t.note), index().on(t.accountId, t.createdAt), check("customer_note_length", sql`char_length(${t.note}) between 3 and 120`)]);
export const guestSessions = pgTable("guest_sessions", {
  hash: text().primaryKey(),
  expires: timestamp({ withTimezone: true }).notNull(),
  // A signed-in customer's sessions all point at one account; that link is what lets order history become memory.
  accountId: uuid("account_id").references(() => customerAccounts.id),
});
export const customers = pgTable("customers", {
  id: uuid().defaultRandom().primaryKey(),
  storeId: uuid("store_id").notNull().references(() => stores.id),
  guestHash: text("guest_hash").references(() => guestSessions.hash),
  name: text().notNull(),
  searchName: text("search_name").notNull(),
  createdAt: created(),
}, t => [unique().on(t.storeId, t.id), unique().on(t.storeId, t.guestHash, t.searchName), index().on(t.storeId, t.searchName)]);
export const rateLimits = pgTable("rate_limits", {
  key: text().primaryKey(),
  count: integer().notNull(),
  until: timestamp({ withTimezone: true }).notNull(),
});
export const ingredients = pgTable("ingredients", {
  id: uuid().defaultRandom().primaryKey(),
  storeId: uuid("store_id").notNull().references(() => stores.id),
  code: text().notNull(),
  name: text().notNull(),
  kcalPer100: integer("kcal_per_100").notNull(),
  source: text().$type<NutritionSource>().default("recipe").notNull(),
}, t => [unique().on(t.storeId, t.code), check("ingredient_kcal_range", sql`${t.kcalPer100} between 0 and 1000`)]);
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
  flavor: text().default("").notNull(),
  ingredients: text().default("").notNull(),
  nutrition: jsonb().$type<ProductNutrition>(),
  recipe: jsonb().$type<ProductRecipe>(),
  includedToppings: jsonb("included_toppings").$type<string[]>().default([]).notNull(),
  toppings: jsonb().$type<Topping[]>().default([]).notNull(),
  maxToppings: integer("max_toppings").default(MAX_TOPPINGS).notNull(),
}, t => [unique().on(t.storeId, t.sku), check("product_price_nonnegative", sql`${t.price} >= 0`)]);
export const inventory = pgTable("inventory", {
  productId: uuid("product_id").primaryKey().references(() => products.id),
  stock: integer().default(0).notNull(),
}, t => [check("inventory_stock_nonnegative", sql`${t.stock} >= 0`)]);
export const optionGroups = pgTable("product_option_groups", {
  id: uuid().defaultRandom().primaryKey(),
  productId: uuid("product_id").notNull().references(() => products.id),
  code: text().notNull(),
  defaultChoice: text("default_choice"),
}, t => [unique().on(t.productId, t.code)]);
export const productOptions = pgTable("product_options", {
  id: uuid().defaultRandom().primaryKey(),
  groupId: uuid("group_id").notNull().references(() => optionGroups.id, { onDelete: "cascade" }),
  code: text().notNull(),
  label: text().notNull(),
  extra: integer().default(0).notNull(),
  position: integer().notNull(),
}, t => [unique().on(t.groupId, t.code), check("option_extra_nonnegative", sql`${t.extra} >= 0`)]);
export const conversations = pgTable("conversations", {
  id: uuid().defaultRandom().primaryKey(),
  storeId: uuid("store_id").notNull().references(() => stores.id),
  channel: channel().notNull(),
  guestHash: text("guest_hash").references(() => guestSessions.hash),
  sellerId: uuid("seller_id").references(() => users.id),
  focusOrderId: uuid("focus_order_id").references((): AnyPgColumn => orders.id, { onDelete: "set null" }),
  pendingQuote: jsonb("pending_quote").$type<DraftQuote>(),
  title: text(),
  // Older messages are folded into summary; only messages after summaryUntil go back to the model verbatim.
  summary: text(),
  summaryUntil: timestamp("summary_until", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  createdAt: created(),
}, t => [
  index().on(t.storeId, t.guestHash, t.updatedAt), index().on(t.storeId, t.sellerId, t.updatedAt),
  check("conversation_actor", sql`(${t.channel} = 'CUSTOMER' and ${t.guestHash} is not null and ${t.sellerId} is null) or
    (${t.channel} = 'SELLER' and ${t.sellerId} is not null and ${t.guestHash} is null)`),
]);
export const messages = pgTable("messages", {
  id: uuid().defaultRandom().primaryKey(),
  conversationId: uuid("conversation_id").notNull().references(() => conversations.id),
  role: messageRole().notNull(),
  content: text().notNull(),
  createdAt: created(),
}, t => [index().on(t.conversationId, t.createdAt, t.id)]);
export const agentRuns = pgTable("agent_runs", {
  id: uuid().defaultRandom().primaryKey(),
  conversationId: uuid("conversation_id").notNull().references(() => conversations.id),
  requestId: uuid("request_id").notNull().unique(),
  actorKind: channel("actor_kind").notNull(),
  model: text().notNull(),
  state: text().default("RUNNING").notNull(),
  tokensIn: integer("tokens_in").default(0).notNull(),
  tokensOut: integer("tokens_out").default(0).notNull(),
  reservedTokens: integer("reserved_tokens").default(0).notNull(),
  elapsedMs: integer("elapsed_ms"),
  createdAt: created(),
}, t => [index().on(t.createdAt), index().on(t.conversationId, t.createdAt),
  uniqueIndex("agent_runs_one_active_per_conversation").on(t.conversationId).where(sql`${t.state} = 'RUNNING'`)]);
export const agentActions = pgTable("agent_actions", {
  id: uuid().defaultRandom().primaryKey(),
  runId: uuid("run_id").notNull().references(() => agentRuns.id),
  toolCallId: text("tool_call_id").notNull(),
  tool: text().notNull(),
  inputRedacted: jsonb("input_redacted").$type<Record<string, unknown>>().notNull(),
  resultStatus: text("result_status").notNull(),
  elapsedMs: integer("elapsed_ms").notNull(),
  createdAt: created(),
}, t => [unique().on(t.runId, t.toolCallId), index().on(t.runId, t.createdAt)]);
export const promotions = pgTable("promotions", {
  id: uuid().defaultRandom().primaryKey(),
  storeId: uuid("store_id").notNull().references(() => stores.id),
  customerId: uuid("customer_id"),
  code: text().notNull(),
  type: promotionType().notNull(),
  value: integer().notNull(),
  minSpend: integer("min_spend").default(0).notNull(),
  startAt: timestamp("start_at", { withTimezone: true }).notNull(),
  endAt: timestamp("end_at", { withTimezone: true }).notNull(),
  isActive: boolean("is_active").default(true).notNull(),
}, t => [unique().on(t.storeId, t.code),
  foreignKey({ columns: [t.storeId, t.customerId], foreignColumns: [customers.storeId, customers.id], name: "promotions_store_customer_fk" }),
  check("promotion_valid", sql`${t.value} > 0 and ${t.minSpend} >= 0 and
  ${t.startAt} < ${t.endAt} and (${t.type} <> 'PERCENT' or ${t.value} <= 100)`)]);
export const orders = pgTable("orders", {
  id: uuid().defaultRandom().primaryKey(),
  storeId: uuid("store_id").notNull().references(() => stores.id),
  customerId: uuid("customer_id"),
  guestHash: text("guest_hash").references(() => guestSessions.hash),
  conversationId: uuid("conversation_id").references(() => conversations.id),
  source: orderSource().default("MENU").notNull(),
  code: text().notNull(),
  requestKey: uuid("request_key").notNull(),
  requestHash: text("request_hash").notNull(),
  customerName: text("customer_name").notNull(),
  note: text().default("").notNull(),
  status: status().default("PENDING_CONFIRMATION").notNull(),
  subtotal: integer().default(0).notNull(),
  discount: integer().default(0).notNull(),
  promotionCode: text("promotion_code"),
  total: integer().notNull(),
  version: integer().default(1).notNull(),
  reason: text(),
  createdAt: created(),
}, t => [unique().on(t.storeId, t.code), unique().on(t.guestHash, t.requestKey),
  foreignKey({ columns: [t.storeId, t.customerId], foreignColumns: [customers.storeId, customers.id], name: "orders_store_customer_fk" }),
  index().on(t.storeId, t.customerId, t.createdAt),
  index().on(t.storeId, t.status, t.createdAt), index().on(t.conversationId, t.createdAt),
  uniqueIndex("orders_one_pending_per_conversation").on(t.conversationId).where(sql`${t.status} = 'PENDING_CONFIRMATION'`),
  check("order_total_nonnegative", sql`${t.total} >= 0`),
  check("order_pricing", sql`${t.discount} >= 0 and ${t.subtotal} = ${t.total} + ${t.discount}`),
  check("order_source_actor", sql`(${t.source} = 'MENU' and ${t.guestHash} is not null and ${t.conversationId} is null) or
    (${t.source} = 'CUSTOMER_CHAT' and ${t.guestHash} is not null and ${t.conversationId} is not null) or
    (${t.source} = 'SELLER_CHAT' and ${t.guestHash} is null and ${t.conversationId} is not null)`),
]);
export const orderItems = pgTable("order_items", {
  id: uuid().defaultRandom().primaryKey(),
  position: integer().notNull(),
  orderId: uuid("order_id").notNull().references(() => orders.id),
  productId: uuid("product_id").notNull().references(() => products.id),
  name: text().notNull(),
  quantity: integer().notNull(),
  options: jsonb().$type<Options>().notNull(),
  toppingDetails: jsonb("topping_details").$type<ToppingPrice[]>().default([]).notNull(),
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
export const approvalNonces = pgTable("approval_nonces", {
  hash: text().primaryKey(),
  orderId: uuid("order_id").notNull().references(() => orders.id),
  userId: uuid("user_id").notNull().references(() => users.id),
  version: integer().notNull(),
  expires: timestamp({ withTimezone: true }).notNull(),
  consumedAt: timestamp("consumed_at", { withTimezone: true }),
}, t => [unique().on(t.orderId, t.userId)]);
export const inventoryMovements = pgTable("inventory_movements", {
  id: uuid().defaultRandom().primaryKey(),
  productId: uuid("product_id").notNull().references(() => products.id),
  orderId: uuid("order_id").references(() => orders.id),
  actorId: uuid("actor_id").references(() => users.id),
  kind: text().notNull(),
  delta: integer().notNull(),
  reason: text(),
  requestKey: uuid("request_key").unique(),
  createdAt: created(),
}, t => [unique().on(t.orderId, t.productId, t.kind)]);
export const dailyBriefs = pgTable("daily_briefs", {
  id: uuid().defaultRandom().primaryKey(),
  storeId: uuid("store_id").notNull().references(() => stores.id),
  day: text().notNull(),
  facts: jsonb().$type<Record<string, unknown>>().notNull(),
  summary: text().notNull(),
  createdAt: created(),
}, t => [unique().on(t.storeId, t.day)]);
export const payments = pgTable("payments", {
  id: uuid().defaultRandom().primaryKey(),
  orderId: uuid("order_id").notNull().references(() => orders.id),
  actorId: uuid("actor_id").notNull().references(() => users.id),
  amount: integer().notNull(),
  method: text().default("CASH").notNull(),
  provider: text().default("CASH").notNull(),
  status: paymentStatus().default("PAID").notNull(),
  idempotencyKey: uuid("idempotency_key").defaultRandom().notNull().unique(),
  paidAt: timestamp("paid_at", { withTimezone: true }).defaultNow(),
  createdAt: created(),
}, t => [index().on(t.paidAt), index().on(t.orderId, t.createdAt),
  uniqueIndex("payments_only_one_active").on(t.orderId).where(sql`${t.status} in ('PENDING', 'PAID')`),
  check("payment_amount_nonnegative", sql`${t.amount} >= 0`),
  check("payment_paid_timestamp", sql`(${t.status} = 'PAID') = (${t.paidAt} is not null)`),
]);
export const paymentEvents = pgTable("payment_events", {
  eventId: text("event_id").primaryKey(),
  paymentId: uuid("payment_id").notNull().references(() => payments.id),
  payloadHash: text("payload_hash").notNull(),
  result: paymentStatus().notNull(),
  receivedAt: timestamp("received_at", { withTimezone: true }).defaultNow().notNull(),
}, t => [index().on(t.paymentId)]);
