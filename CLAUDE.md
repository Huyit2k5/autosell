# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

TwoChickens (package name `quan-ha`, repo "autosell"): a takeaway drink shop. Customers order from a menu or an AI chat and pick up at the counter; sellers (OWNER/STAFF) run an inbox, products, stock and an AI assistant. Next.js 16 + React 19, PostgreSQL 17 via Drizzle, Vercel AI SDK v6. All user-facing text, error messages and agent prompts are Vietnamese. The main README is [docs/README.md](docs/README.md) (Vietnamese); [docs/AutoSell_System_Design.html](docs/AutoSell_System_Design.html) documents the architecture.

## Commands

```sh
npm run dev                # needs .env.local (copy .env.example) and a running Postgres
npm run typecheck
npm run build              # required before e2e and evals (they run `next start`)
npm run db:migrate         # apply drizzle/*.sql
npm run db:generate        # after editing src/server/schema.ts
npm run db:demo            # seed demo menu + accounts (idempotent); db:seed = production seed
npm run test:unit          # vitest, no DB
npx vitest run tests/unit/pricing.test.ts -t "name"   # single unit test
npm run test:integration   # needs TEST_DATABASE_URL
npm run test:e2e           # Playwright; needs build + TEST_DATABASE_URL (or TEST_BASE_URL)
npx playwright test tests/operations.spec.ts -g "name" # single e2e test
npm run ai:smoke           # one live tool call against the configured LLM
npm run ai:eval            # evals/cases.jsonl -> test-results/autosell-eval.md
```

Local DB: `docker run --name quanha-db -e POSTGRES_USER=quanha -e POSTGRES_DB=quanha -e POSTGRES_PASSWORD=dev-local-only -p 127.0.0.1:5432:5432 -d postgres:17-alpine`. Demo logins: `owner@quanha.local` / `QuanHa-demo-owner!`, `staff@quanha.local` / `QuanHa-demo-staff!`. Store slug is `quan-ha` (`/shop/quan-ha`).

### Test databases

Integration, e2e and eval runs write orders and change stock, so each needs its own freshly migrated + `db:demo`-seeded database in `TEST_DATABASE_URL` (a new one per eval run). With `TEST_DATABASE_URL` set, Playwright starts the app itself on port 3100 with `PAYMENT_MODE=mock`; evals use `EVAL_PORT` (default 3101).

By default e2e and evals do not call a real LLM: [tests/fixtures/model-fixture.ts](tests/fixtures/model-fixture.ts) is a local fake OpenAI-compatible server, wired in through `AUTOSELL_MODEL_FIXTURE_PORT` (honored by `agentModel()` only when `APP_ORIGIN` is localhost). `TEST_AI_LIVE=1` uses the configured provider instead and writes `autosell-eval-live.md`. Eval filters: `EVAL_CASE_IDS=T01,T02`, `EVAL_CASE_FILE=evals/order-regressions.jsonl`, `EVAL_RUN_NAME=suffix`. Live runs are capped by `DAILY_TOKEN_BUDGET`.

## Architecture

- **One API route.** Every backend endpoint is dispatched by hand in [src/app/api/[...path]/route.ts](src/app/api/[...path]/route.ts) by matching `[area, id, operation, subId]` path segments; there are no other route handlers. It enforces origin checks on non-GET (`assertOrigin`: the `Origin` header must equal `APP_ORIGIN` or an entry of `EXTRA_ALLOWED_ORIGINS`, otherwise 403 "Yêu cầu có nguồn không hợp lệ"), a 24 KB body cap, rate limits (`limit`), zod parsing via `src/server/validation.ts`, and maps `AppError(status, message)` to JSON. Add new endpoints there.
- **Layers.** `src/app` pages and `src/components` (client UI; `src/lib/client.ts` is the fetch wrapper) -> `src/server/*` domain services (orders, catalog, pricing, drafts, customers, auth) -> Drizzle schema in `src/server/schema.ts`. `src/lib` holds code shared by client and server (domain types, money/normalize, nutrition, product search, chat event types).
- **Auth.** Customers are anonymous guest sessions (cookie, stored hashed). They may also register or sign in (`customer_accounts`, `src/server/accounts.ts`, `/account`): that sets `guest_sessions.account_id` on the current session (or a new one on another device), and the agent's "usual drinks" memory is derived from the account's past `order_items` (`usualDrinks`/`accountNote`, injected into the customer system prompt), never stored separately. Free-text preferences the customer states live in `customer_notes` (max 20 per account, saved by the `remember_preference` tool, listed and deletable on `/account`) and go into the same prompt block as data. The `list_my_orders` tool (`recentOrders`) lets a signed-in customer's agent read the account's last 10 placed orders across devices. Sellers log in with a session cookie and have role OWNER or STAFF. Data is always scoped by `storeId`, and customer data additionally by `guestHash`.
- **Pricing is server-authoritative.** `src/server/pricing.ts` + `priceStoreCart` in `orders.ts` recompute prices, options, toppings and promotions; the client and the LLM never supply prices.
- **Nutrition is derived.** `ingredients` (kcal per 100 g/ml) plus `products.recipe` (grams per size, optional sugar scaling) feed `withDerivedNutrition` in `src/lib/nutrition.ts`, which `catalog()` applies on every read, so kcal never goes stale. Products without a recipe keep their hand-typed `nutrition` profiles. Recipes are stripped from the public menu (`catalog(..., { recipe: true })` or `includeHidden` keeps them) and the agent explains them through `get_nutrition_breakdown`.
- **Order lifecycle.** `order_status` enum: `PENDING_CONFIRMATION -> CONFIRMED -> PREPARING -> READY -> COMPLETED` (plus CANCELLED and PAYMENT_* states). `order_source` is MENU, CUSTOMER_CHAT or SELLER_CHAT, and a DB check constraint ties each source to which actor columns must be set. At most one pending order per conversation (partial unique index). Orders carry a `version` used for optimistic concurrency.

### AI agent (`src/server/agent/`)

- `runner.ts` `openChat(actor, message)` builds the turn: loads the system prompt from `prompts/customer.md` or `prompts/seller.md` at runtime (read from `process.cwd()`, so those files ship with the app), calls `streamText`, and streams NDJSON `ChatEvent`s (types in `src/lib/chat.ts`). It also has deterministic regex shortcuts on the normalized (diacritic-stripped) message, e.g. quote confirmation ("chốt đơn") and calorie/price-limit searches.
- `policies.ts` is the tool allowlist: customer < seller (adds `get_customer`) < owner (adds `get_sales_summary`). `tools.ts` defines the tools with zod schemas; every tool call goes through a `ToolObserver` that logs a redacted record to `agent_actions`.
- `model.ts` picks the provider from `LLM_PROVIDER` (`openai-compatible` default, `openai`, `gemini`) and enforces `MAX_TOOL_CALLS_PER_TURN` (max 6) and `DAILY_TOKEN_BUDGET`.
- **The agent never finalizes an order.** Customer chat has no order tools: `set_cart` only emits a `cart` event, and `AgentChat` writes it to the localStorage cart (`cart-store.ts`) and shows a "Mua tiếp / Về giỏ hàng" dialog. The customer places an ordinary MENU order on `/cart`. Each customer chat POST carries the current cart (`chatMessage.cart`) so `openChat` can put it in the system prompt and let `set_cart` resend the full cart. Sellers can still create or update a draft (`src/server/drafts.ts`) in PENDING_CONFIRMATION, which they confirm through `src/server/payment/approval.ts`: `issueApprovalNonce` (5-min single-use nonce bound to order version and seller) then `confirmDraft`, which re-prices, moves stock and may start a payment. A customer "chốt đơn" after a `calculate_cart` quote is handled deterministically in `openChat` (retained `pendingQuote` -> `set_cart`).
- Conversations and messages persist in Postgres (`conversations.ts`); a seller conversation can "focus" an order.
- Langfuse tracing is opt-in: with `LANGFUSE_SECRET_KEY` set, `src/instrumentation.ts` registers the OTel `LangfuseSpanProcessor`, each turn in `openChat` becomes an `agent` observation (session = conversation id, user = seller id or guest hash), and `streamText` emits AI SDK v6 `experimental_telemetry` spans under it.

### Automation (rules decide, the model only writes)

- **Auto-confirm** (`autoConfirmOrder` in `orders.ts`, called after a MENU order is placed): when `stores.auto_confirm_max` is set, a MENU order up to that total and `AUTO_CONFIRM_MAX_CUPS` cups, from a customer (same guest session or same account) with a COMPLETED order before, is moved to CONFIRMED with stock reserved in the same transaction. A null `actor_id` in `order_events` and `inventory_movements` marks the system. Any failure leaves the order for staff. Chat drafts are never auto-confirmed.
- **Daily brief** (`src/server/brief.ts`, owner only, shown on `/inbox`): there is no scheduler, so the first owner request each day builds `briefFacts` (cups per product, revenue, low stock from `inventory`, no-sales) and asks the model for a short summary, falling back to `plainSummary`. It is stored once per day in `daily_briefs`. Stock is per product (cups) only; ingredient-level stock and forecasting do not exist, and only products with a `recipe` could feed it.

### Payments

`src/server/payment/` has a `PaymentAdapter` with only a mock implementation. `PAYMENT_MODE=off|mock`; webhooks at `POST /api/webhooks/payment` are HMAC-signed with `PAYMENT_WEBHOOK_SECRET`. Real money is cash collected at the counter.

## Conventions

- Schema changes: edit `src/server/schema.ts`, run `npm run db:generate`, commit the SQL and the `drizzle/meta` snapshot. Hand-written migrations (e.g. `0002_rename...`) also exist in `drizzle/`.
- Throw `AppError(httpStatus, vietnameseMessage, detail?)` for expected failures; customer-facing agent errors must not leak internal detail (see `actionMessage` in `runner.ts`).
- When changing agent behavior, add or update cases in `evals/cases.jsonl` and run the relevant `EVAL_CASE_IDS`.
- Deployment: Docker Compose (`web` + `postgres` + Caddy for HTTPS), see docs/README.md and [docs/aws-deployment.md](docs/aws-deployment.md).
