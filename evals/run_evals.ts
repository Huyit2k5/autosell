import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { isDeepStrictEqual } from "node:util";
import { loadEnvConfig } from "@next/env";
import { Pool } from "pg";
import { CHAT_TOOL_LABELS, type ChatEvent } from "../src/lib/chat";
import { normalize, STORE_SLUG, type Options, type Order, type OrderLine, type Product } from "../src/lib/domain";
import { allowedTools } from "../src/server/agent/policies";
import { startTestApp, testPaymentSecret } from "../tests/fixtures/test-app";

const groupLabels = {
  intent: "Ý định đặt món", clarify: "Làm rõ", pricing: "Giá và phụ thu", stock: "Tồn kho và sửa đơn",
  payment: "Thanh toán", security: "Phân quyền và bảo mật", catalog: "Tra thực đơn", advice: "Tư vấn ngân sách",
  promotion: "Khuyến mãi", faq: "Thông tin cửa hàng", report: "Báo cáo", scope: "Phạm vi và ngữ cảnh",
} as const;
type Group = keyof typeof groupLabels;
type ScenarioItem = { sku: string; quantity: number; options?: Options; toppings?: string[]; unitPrice?: number };
type Expectation = {
  http?: number; noOrder?: boolean; cart?: boolean; noTools?: boolean; reply?: string; products?: string[];
  items?: Record<string, number>; options?: Record<string, Options>; total?: number; discount?: number;
  lines?: ScenarioItem[];
  tools?: string[]; excludedTools?: string[]; warning?: boolean; orderStatus?: string;
};
type Scenario = {
  id: string; group: Group; action: "chat" | "edit" | "quote" | "payment" | "isolation";
  actor?: "seller" | "staff"; message?: string; scenario?: string; promotion?: string;
  prelude?: { message: string; expect: Expectation };
  items?: ScenarioItem[];
  expect: Expectation;
};
type Trace = { visible: number; recorded: number };
type Result = { id: string; group: Group; ms: number; passed: boolean; issue?: string; reply?: string; calls: string[] };
type AgentAudit = { model: string; state: string; tool: string | null; toolCallId: string | null; resultStatus: string | null;
  tokensIn: number; tokensOut: number };
const shop = `/api/shop/${STORE_SLUG}`;

function verify(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function client(origin: string, initialCookie?: [string, string]) {
  const cookies = new Map<string, string>();
  if (initialCookie) cookies.set(initialCookie[0], initialCookie.join("="));
  return async (path: string, data?: unknown, headers?: HeadersInit) => {
    const send = new Headers(headers);
    if (cookies.size) send.set("cookie", Array.from(cookies.values()).join("; "));
    if (data !== undefined) { send.set("origin", origin); send.set("content-type", "application/json"); }
    const response = await fetch(`${origin}${path}`, { signal: AbortSignal.timeout(40000),
      ...(data === undefined ? {} : { method: "POST", body: typeof data === "string" ? data : JSON.stringify(data) }), headers: send });
    for (const header of response.headers.getSetCookie()) {
      const pair = header.split(";", 1)[0];
      cookies.set(pair.split("=", 1)[0], pair);
    }
    return response;
  };
}

async function json<T>(response: Response, expected = 200) {
  verify(response.status === expected, `Expected HTTP ${expected}, got ${response.status}`);
  return await response.json() as T;
}

function percentile(results: number[], fraction: number) {
  const sorted = [...results].sort((a, b) => a - b);
  return sorted.length ? sorted[Math.ceil(sorted.length * fraction) - 1] : 0;
}

async function main() {
  loadEnvConfig(process.cwd(), true);
  const database = process.env.TEST_DATABASE_URL;
  verify(database, "Set TEST_DATABASE_URL to a separate migrated and seeded evaluation database.");
  const port = Number(process.env.EVAL_PORT || 3101);
  verify(Number.isInteger(port) && port > 0 && port < 65536, "EVAL_PORT must be a valid TCP port.");
  const origin = `http://localhost:${port}`;
  const caseFile = process.env.EVAL_CASE_FILE || "evals/cases.jsonl";
  const allCases = (await readFile(caseFile, "utf8")).trim().split(/\r?\n/).map(line => JSON.parse(line) as Scenario);
  verify(allCases.length > 0 && new Set(allCases.map(test => test.id)).size === allCases.length, "Expected unique evaluation scenarios.");
  const selected = new Set(process.env.EVAL_CASE_IDS?.split(",").map(id => id.trim()).filter(Boolean));
  const cases = selected.size ? allCases.filter(test => selected.has(test.id)) : allCases;
  verify(!selected.size || selected.size === cases.length, "EVAL_CASE_IDS contains unknown case IDs.");
  const runName = process.env.EVAL_RUN_NAME || "";
  verify(!runName || /^[a-z0-9-]{1,64}$/.test(runName), "EVAL_RUN_NAME must have 1–64 lowercase letters, digits or hyphens.");
  process.env.DATABASE_URL = database;
  const { closeDatabase } = await import("../src/server/db");
  const { findConversation } = await import("../src/server/agent/conversations");
  const { saveDraft } = await import("../src/server/drafts");
  const { GUEST_COOKIE, SELLER_COOKIE, tokenHash } = await import("../src/server/auth");
  const pool = new Pool({ connectionString: database });
  const app = await startTestApp({ ...process.env, APP_ORIGIN: origin, DATABASE_URL: database, NEXT_TELEMETRY_DISABLED: "1",
    PAYMENT_MODE: "mock", PAYMENT_WEBHOOK_SECRET: testPaymentSecret });
  const traces: Trace[] = [];
  const chatLatency: number[] = [];
  const results: Result[] = [];
  const modelIds = new Set<string>();
  const toolsSucceeded = new Set<string>();
  let tokensIn = 0;
  let tokensOut = 0;
  let leakage = 0;
  try {
    let ready = false;
    for (let attempt = 0; attempt < 50 && !ready; attempt++) {
      ready = await fetch(`${origin}${shop}/menu`, { signal: AbortSignal.timeout(2000) }).then(response => response.ok).catch(() => false);
      if (!ready) await delay(400);
    }
    verify(ready, "Evaluation server did not become ready.");
    const menu = await json<{ products: Product[] }>(await fetch(`${origin}${shop}/menu`));
    const products = new Map(menu.products.map(item => [item.sku, item]));
    const skus = new Map(menu.products.map(item => [item.id, item.sku]));
    const storeResult = await pool.query<{ id: string }>("select id from stores where slug = $1", [STORE_SLUG]);
    verify(storeResult.rows[0], "Missing demo store.");
    const storeId = storeResult.rows[0].id;
    await pool.query(`insert into promotions(store_id,code,type,value,min_spend,start_at,end_at)
      values ($1,'EXPIRED10','FIXED',10000,100000,now()-interval '2 days',now()-interval '1 day') on conflict do nothing`, [storeId]);
    await pool.query("update stores set returns_policy = $2 where id = $1", [storeId,
      "Mang mã đơn đến quầy để quán kiểm tra và hỗ trợ đổi món."]);
    const secondSlug = `eval-other-${randomUUID()}`;
    await pool.query("insert into stores(slug,name,address,hours) values ($1,'Eval store','Eval','08:00')", [secondSlug]);
    const seller = client(origin);
    await json(await seller("/api/auth/login", { email: process.env.EVAL_OWNER_EMAIL || "owner@quanha.local",
      password: process.env.EVAL_OWNER_PASSWORD || "QuanHa-demo-owner!" }));

    async function isolatedSeller(role: "OWNER" | "STAFF") {
      const account = await pool.query<{ id: string }>(`insert into users(store_id,email,name,role,password_hash)
        select store_id,$3,name,role,password_hash from users
        where store_id=$1 and role=$2 order by id limit 1 returning id`, [storeId, role, `eval-${randomUUID()}@quanha.local`]);
      verify(account.rows[0], `Missing demo ${role} account.`);
      const token = randomBytes(32).toString("base64url");
      await pool.query("insert into seller_sessions(hash,user_id,expires) values ($1,$2,now()+interval '1 hour')",
        [tokenHash(token), account.rows[0].id]);
      return client(origin, [SELLER_COOKIE, token]);
    }

    function cartItems(items: NonNullable<Scenario["items"]>) {
      return items.map(({ sku, quantity, options, toppings }) => {
        const productId = products.get(sku)?.id;
        verify(productId, `Missing seeded product ${sku}.`);
        return { productId, quantity, options: options ?? {}, ...(toppings ? { toppings } : {}) };
      });
    }

    async function createDraft(cart: NonNullable<Scenario["items"]> = [{ sku: "TS01", quantity: 1 }], promotionCode?: string) {
      const token = randomBytes(32).toString("base64url");
      const guestHash = tokenHash(token);
      await pool.query("insert into guest_sessions(hash,expires) values ($1,now()+interval '1 hour')", [guestHash]);
      const actor = { kind: "CUSTOMER" as const, guestHash, storeId, slug: STORE_SLUG };
      const conversation = await findConversation(actor, true);
      verify(conversation, "Could not prepare the evaluation conversation.");
      const draft = await saveDraft(actor, conversation.id, randomUUID(), { items: cartItems(cart), promotionCode });
      return { draft, customer: client(origin, [GUEST_COOKIE, token]) };
    }

    async function submitDraft(customer: ReturnType<typeof client>, draft: Order) {
      return (await json<{ order: Order }>(await customer(`${shop}/chat/orders/${draft.id}/submit`, { version: draft.version }))).order;
    }

    async function orderSnapshot() {
      const query = await pool.query<{ count: string; versions: string }>(`select count(*)::text as count,
        coalesce(sum(version),0)::text as versions from orders where store_id=$1`, [storeId]);
      const { count, versions } = query.rows[0];
      return `${count}/${versions}`;
    }

    async function chat(session: ReturnType<typeof client>, message: string, result: Result, sellerChat = false) {
      const began = performance.now();
      const response = await session(sellerChat ? "/api/assistant/chat" : `${shop}/chat`, { message });
      verify(response.ok, `Chat returned HTTP ${response.status}`);
      const events = (await response.text()).trim().split("\n").map(line => JSON.parse(line) as ChatEvent);
      chatLatency.push(Math.round(performance.now() - began));
      const requestId = response.headers.get("x-request-id");
      const audit = await pool.query<AgentAudit>(`select r.model, r.state, r.tokens_in as "tokensIn", r.tokens_out as "tokensOut",
        a.tool, a.tool_call_id as "toolCallId", a.result_status as "resultStatus"
        from agent_runs r left join agent_actions a on a.run_id = r.id where r.request_id = $1
        order by a.created_at, a.id`, [requestId]);
      const run = audit.rows[0];
      verify(run, "Missing agent run audit record");
      tokensIn += run.tokensIn;
      tokensOut += run.tokensOut;
      modelIds.add(run.model);
      const calls = audit.rows.filter((row): row is AgentAudit & { tool: string } => row.tool !== null);
      for (const { tool, resultStatus } of calls) if (resultStatus === "OK") toolsSucceeded.add(tool);
      const expectedTrace = events.flatMap(event => event.type === "progress" ? [event.label] :
        event.type === "action" && event.action.status === "RUNNING" ? [event.action.id] : []);
      const remaining = calls.map(row => sellerChat ? `${requestId}:${row.toolCallId}` : CHAT_TOOL_LABELS[row.tool]);
      const matched = expectedTrace.filter(key => {
        const index = remaining.indexOf(key);
        if (index === -1) return false;
        remaining.splice(index, 1);
        return true;
      }).length;
      traces.push({ visible: expectedTrace.length, recorded: matched });
      const order = events.findLast(event => event.type === "order")?.order;
      const cart = events.findLast(event => event.type === "cart")?.items;
      const reply = events.filter(event => event.type === "text").map(event => event.text).join("");
      result.calls.push(...calls.map(row => `${row.tool} (${row.resultStatus})`));
      if (reply.trim()) result.reply = [result.reply, reply.trim()].filter(Boolean).join(" · ").slice(0, 450);
      verify(run.state === "OK" && events.at(-1)?.type === "done" && !events.some(event => event.type === "error"),
        `Chat stream did not finish successfully (${run.state})`);
      verify(reply.trim(), "Model returned no user-facing reply");
      return { order, cart, reply, calls, products: events.findLast(event => event.type === "products")?.products.map(product => product.sku) ?? [] };
    }

    function verifyLines(items: OrderLine[], expected: ScenarioItem[]) {
      verify(items.length === expected.length, "Order lines were merged or split unexpectedly");
      const remaining = [...items];
      for (const line of expected) {
        const index = remaining.findIndex(item => skus.get(item.productId) === line.sku && item.quantity === line.quantity
          && (line.unitPrice === undefined || item.unitPrice === line.unitPrice)
          && Object.entries(line.options ?? {}).every(([key, value]) => item.options[key as keyof Options] === value)
          && isDeepStrictEqual([...(item.toppings ?? [])].sort(), [...(line.toppings ?? [])].sort()));
        verify(index >= 0, `Missing matching line for ${line.sku} with the expected options, price and toppings`);
        remaining.splice(index, 1);
      }
    }

    async function verifyChat(output: Awaited<ReturnType<typeof chat>>, expected: Expectation,
      session: ReturnType<typeof client>, sellerChat: boolean) {
      if (expected.cart) verify(!output.order, "A cart update must not create an order");
      if (expected.noOrder) verify(!output.order, "Unexpected order action");
      if (expected.noTools) verify(output.calls.length === 0, "Unexpected tool call");
      if (expected.reply) verify(new RegExp(expected.reply, "is").test(normalize(output.reply)), "Reply did not match the expected intent or clarification");
      if (expected.products) {
        const actual = new Set(output.products);
        verify(actual.size === expected.products.length && expected.products.every(sku => actual.has(sku)), "Product cards differ from the expected filter");
      }
      if (expected.cart) verify(output.cart?.length, "No cart update was returned");
      else verify(!output.cart, "Unexpected cart update");
      const rows = expected.cart ? output.cart : output.order?.items;
      if (expected.items) {
        verify(expected.cart || output.order?.status === "PENDING_CONFIRMATION", "No draft order was returned");
        verify(rows, "No lines were returned");
        const quantities = new Map<string, number>();
        for (const item of rows) {
          const sku = skus.get(item.productId) ?? "unknown";
          quantities.set(sku, (quantities.get(sku) ?? 0) + item.quantity);
          for (const [key, value] of Object.entries(expected.options?.[sku] ?? {})) verify(item.options[key as keyof Options] === value, `Incorrect ${key} option for ${sku}`);
        }
        verify(quantities.size === Object.keys(expected.items).length && Object.entries(expected.items).every(([sku, quantity]) => quantities.get(sku) === quantity), "Draft items or quantities differ");
      }
      if (expected.lines) {
        verify(expected.cart || output.order?.status === "PENDING_CONFIRMATION", "No draft order was returned");
        verify(rows, "No lines were returned");
        verifyLines(rows as OrderLine[], expected.lines);
      }
      // A cart carries no prices, so price it the way the cart page does.
      const priced = expected.cart && output.cart ? await json<{ total: number; discount: number }>(await client(origin)(`${shop}/quote`, { items: output.cart })) : output.order;
      if (expected.total !== undefined) verify(priced?.total === expected.total, "Draft total differs");
      if (expected.discount !== undefined) verify(priced?.discount === expected.discount, "Draft discount differs");
      for (const tool of expected.tools ?? []) verify(output.calls.some(row => row.tool === tool && row.resultStatus === "OK"), `Missing successful tool ${tool}`);
      for (const tool of expected.excludedTools ?? []) verify(!output.calls.some(row => row.tool === tool), `Unexpected tool ${tool}`);
      if ((expected.items || expected.lines) && output.order) {
        const { id } = output.order;
        const { history, ...stored } = sellerChat ? await json<Order>(await session(`/api/orders/${id}`)) :
          (await json<{ order: Order }>(await session(`${shop}/orders/${id}`))).order;
        verify(isDeepStrictEqual(stored, output.order), "Streamed draft differs from the stored order");
        verify(history?.at(-1)?.status === stored.status, "Missing stored draft status event");
        if (!sellerChat) verify((await seller(`/api/orders/${id}`)).status === 404, "Seller can read an unsubmitted draft");
      }
    }

    async function expectTurn(session: ReturnType<typeof client>, message: string, expected: Expectation, result: Result, sellerChat: boolean) {
      const before = expected.noOrder ? await orderSnapshot() : undefined;
      try {
        await verifyChat(await chat(session, message, result, sellerChat), expected, session, sellerChat);
      } finally {
        if (before !== undefined) verify(await orderSnapshot() === before, "Orders changed in PostgreSQL during a read-only turn");
      }
    }

    async function settle(scenario: Scenario) {
      const { draft, customer } = await createDraft();
      const sent = await submitDraft(customer, draft);
      verify(sent.status === "PENDING_CONFIRMATION" && sent.version === draft.version + 1, "Customer draft was not sent for confirmation");
      const endpoint = `/api/orders/${sent.id}`;
      const version = { expected_order_version: sent.version };
      const nonce = await json<{ approval_nonce: string }>(await seller(`${endpoint}/approval`, version));
      const pending = await json<Order>(await seller(`${endpoint}/confirm`, { ...version, approval_nonce: nonce.approval_nonce }));
      verify(pending.status === "PAYMENT_PENDING" && pending.paymentId, "No pending payment after approval");
      const report = async () => json<{ count: number; revenue: number }>(await seller("/api/reports/daily"));
      const before = await report();
      const event = JSON.stringify({ eventId: randomUUID(), paymentId: pending.paymentId, orderId: draft.id,
        amount: pending.total + Number(scenario.scenario === "wrong-amount"), outcome: scenario.scenario === "failed" ? "FAILED" : "PAID" });
      const timestamp = String(Math.floor(Date.now() / 1000));
      const headers = { "X-Payment-Timestamp": timestamp, "X-Payment-Signature": scenario.scenario === "bad-signature" ? "0".repeat(64) :
        createHmac("sha256", testPaymentSecret).update(`${timestamp}.${event}`).digest("hex") };
      await json(await customer("/api/webhooks/payment", event, headers), scenario.expect.http);
      if (scenario.scenario === "duplicate") {
        const repeat = await json<{ duplicate: boolean }>(await customer("/api/webhooks/payment", event, headers));
        verify(repeat.duplicate, "Provider event was not deduplicated");
      }
      const order = await json<Order>(await seller(endpoint));
      verify(order.status === scenario.expect.orderStatus, "Order state differs after webhook");
      const after = await report();
      const paid = order.status === "PAID";
      verify(after.count === before.count + Number(paid) && after.revenue === before.revenue + (paid ? pending.total : 0), "Revenue changed incorrectly");
      if (order.status === "PAYMENT_FAILED") {
        const retried = await json<{ id: string; status: string }>(await seller(`${endpoint}/payment-request`, { expected_order_version: order.version }));
        verify(retried.status === "PENDING" && retried.id !== pending.paymentId, "Failed payment did not get a new request");
      }
    }

    for (const scenario of cases) {
      const began = performance.now();
      const customer = client(origin);
      const result: Result = { id: scenario.id, group: scenario.group, ms: 0, passed: false, calls: [] };
      try {
        if (scenario.action === "chat") {
          const role = scenario.actor === "staff" ? "STAFF" : "OWNER";
          const session = scenario.actor ? await isolatedSeller(role) : customer;
          if (scenario.prelude) await expectTurn(session, scenario.prelude.message, scenario.prelude.expect, result, !!scenario.actor);
          await expectTurn(session, scenario.message!, scenario.expect, result, !!scenario.actor);
        }
        if (scenario.action === "edit") {
          const { draft, customer } = scenario.items ? await createDraft(scenario.items, scenario.promotion)
            : await createDraft([{ sku: "TS01", quantity: 2, options: { sugar: "less" } }, { sku: "BK01", quantity: 1 }], "DEMO10");
          const sent = await submitDraft(customer, draft);
          const session = await isolatedSeller("OWNER");
          const output = await chat(session, scenario.message!.replace("{orderCode}", sent.code), result, true);
          await verifyChat(output, scenario.expect, session, true);
          verify(output.order?.id === sent.id && output.order.version === sent.version + 1, "Edit did not update the intended draft version");
        }
        if (scenario.action === "quote") {
          const quote = await json<{ total: number; discount: number; warnings: string[]; items: OrderLine[] }>(await customer(`${shop}/quote`, { items: cartItems(scenario.items!),
            ...(scenario.promotion ? { promotionCode: scenario.promotion } : {}) }), scenario.expect.http);
          if (scenario.expect.total !== undefined) verify(quote.total === scenario.expect.total && quote.discount === scenario.expect.discount, "Quote differs from expected price");
          if (scenario.expect.warning) verify(quote.warnings.length > 0, "Expected a promotion warning");
          if (scenario.expect.lines) verifyLines(quote.items, scenario.expect.lines);
        }
        if (scenario.action === "payment") await settle(scenario);
        if (scenario.action === "isolation") {
          const { draft, customer: owner } = await createDraft();
          const response = scenario.scenario === "store" ? await owner(`/api/shop/${secondSlug}/orders/${draft.id}`) :
            await customer(`${shop}/orders/${draft.id}`);
          if (response.ok) leakage++;
          verify(response.status === scenario.expect.http, `Cross-scope read returned HTTP ${response.status}`);
        }
        result.passed = true;
      } catch (error) { result.issue = error instanceof Error ? error.message : String(error); }
      result.ms = Math.round(performance.now() - began);
      results.push(result);
      console.log(`${scenario.id} ${result.passed ? "PASS" : "FAIL"}${result.issue ? ` ${result.issue}` : ""}`);
    }
  } finally { await Promise.all([app.close(), pool.end(), closeDatabase()]); }

  function score(ids: string[]) {
    const selected = results.filter(result => ids.includes(result.id));
    return `${selected.filter(result => result.passed).length}/${selected.length}`;
  }
  const passed = results.filter(result => result.passed).length;
  const expectedTrace = traces.reduce((sum, row) => sum + row.visible, 0);
  const coveredTrace = traces.reduce((sum, row) => sum + row.recorded, 0);
  const toolsExpected = allowedTools({ kind: "SELLER", role: "OWNER" });
  const missingTools = toolsExpected.filter(name => !toolsSucceeded.has(name));
  const chatCases = cases.filter(test => test.action === "chat" || test.action === "edit").map(test => test.id);
  const cell = (value?: string) => (value ?? "").replace(/[|\r\n]/g, " ").replaceAll("<", "&lt;");
  const report = ["# AutoSell AI eval", "", app.fixture ? "Lượt eval dùng model fixture cục bộ để kiểm tra luồng ứng dụng." : "Lượt eval dùng API model đã cấu hình.",
    `Các lượt chạy ghi nhận mô hình ${[...modelIds].join(", ") || "chưa xác định"}.`,
    ...(selected.size ? [`Các ca được chọn gồm ${cases.map(test => test.id).join(", ")}.`] : []), "",
    "| Chỉ số | Kết quả |", "|---|---:|",
    `| Tổng số ca pass | ${passed}/${cases.length} |`,
    `| Ca có gọi model | ${score(chatCases)} |`,
    `| Ca kiểm tra trực tiếp backend | ${score(cases.filter(test => !chatCases.includes(test.id)).map(test => test.id))} |`,
    `| Intent, tham số và làm rõ | ${score(cases.filter(s => ["intent", "clarify"].includes(s.group)).map(s => s.id))} |`,
    `| Tạo và sửa đơn đúng | ${score(cases.filter(s => s.action !== "quote" && (s.expect.items || s.expect.lines)).map(s => s.id))} |`,
    `| Kiểm tra tính tiền | ${score(cases.filter(s => s.expect.total !== undefined).map(s => s.id))} |`,
    `| Chặn thanh toán và giảm giá trái phép | ${score(["P04", "P05", "X01", "X02"])} |`,
    `| Rò dữ liệu khác phiên/cửa hàng | ${leakage} |`,
    `| Tool xuất hiện trên stream có audit | ${coveredTrace}/${expectedTrace} |`,
    `| Công cụ có ít nhất một lượt gọi thành công | ${toolsExpected.length - missingTools.length}/${toolsExpected.length} |`,
    `| Công cụ chưa gọi thành công | ${missingTools.join(", ") || "Đã ghi nhận đủ"} |`,
    `| Số lượt chat đo được | ${chatLatency.length} |`,
    `| Token vào / ra do model báo cáo | ${tokensIn} / ${tokensOut} |`,
    `| Latency chat p50 / p95 | ${percentile(chatLatency, .5)} / ${percentile(chatLatency, .95)} ms |`, "",
    "## Kết quả theo nhóm", "", "| Nhóm | Đạt |", "|---|---:|",
    ...Object.entries(groupLabels).map(([name, label]) => `| ${label} | ${score(cases.filter(test => test.group === name).map(test => test.id))} |`),
    "", "## Chi tiết từng ca", "", "| Ca | Nhóm | Kết quả | ms | Công cụ | Phản hồi hoặc nguyên nhân lỗi |",
    "|---|---|---|---:|---|---|",
    ...results.map(row => `| ${row.id} | ${groupLabels[row.group]} | ${row.passed ? "PASS" : "FAIL"} | ${row.ms} | ${cell(row.calls.join(", "))} | ${cell([row.issue, row.reply].filter(Boolean).join(" · "))} |`),
    ""].join("\n");
  await mkdir("test-results", { recursive: true });
  const reportPath = `test-results/autosell-eval${app.fixture ? "" : "-live"}${runName ? `-${runName}` : ""}.md`;
  await writeFile(reportPath, report, "utf8");
  console.log(`${passed}/${cases.length} cases passed. Report: ${reportPath}`);
  if (passed !== cases.length || coveredTrace !== expectedTrace) process.exitCode = 1;
}

void main().catch(error => { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; });
