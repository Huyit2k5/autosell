import { createHmac, randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { loadEnvConfig } from "@next/env";
import { Pool } from "pg";
import type { ChatEvent } from "../src/lib/chat";
import { normalize, STORE_SLUG, type Options, type Order, type Product } from "../src/lib/domain";
import { startTestApp, testPaymentSecret } from "../tests/fixtures/test-app";

type Group = "intent" | "clarify" | "pricing" | "stock" | "payment" | "security";
type Scenario = {
  id: string; group: Group; action: "chat" | "edit" | "quote" | "payment" | "isolation";
  actor?: "seller"; message?: string; scenario?: string; promotion?: string;
  items?: { sku: string; quantity: number; options?: Options }[];
  expect: { http?: number; noOrder?: boolean; reply?: string; items?: Record<string, number>; options?: Record<string, Options>;
    total?: number; discount?: number; tools?: string[]; warning?: boolean; orderStatus?: string };
};
type Trace = { visible: number; recorded: number };
type Result = { id: string; group: Group; ms: number; passed: boolean; issue?: string };
const shop = `/api/shop/${STORE_SLUG}`;
const draftMessage = "Cho chị 2 trà sữa trân châu ít ngọt và 1 tiramisu, áp mã DEMO10.";

function verify(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function client(origin: string) {
  const cookies = new Map<string, string>();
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
  const origin = "http://localhost:3101";
  const cases = (await readFile("evals/cases.jsonl", "utf8")).trim().split(/\r?\n/).map(line => JSON.parse(line) as Scenario);
  verify(cases.length === 30 && new Set(cases.map(test => test.id)).size === 30, "Expected 30 unique scenarios.");
  const pool = new Pool({ connectionString: database });
  const app = await startTestApp({ ...process.env, APP_ORIGIN: origin, DATABASE_URL: database, NEXT_TELEMETRY_DISABLED: "1",
    PAYMENT_MODE: "mock", PAYMENT_WEBHOOK_SECRET: testPaymentSecret });
  const traces: Trace[] = [];
  const chatLatency: number[] = [];
  const results: Result[] = [];
  const modelIds = new Set<string>();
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
    await pool.query(`insert into promotions(store_id,code,type,value,min_spend,start_at,end_at)
      values ($1,'EXPIRED10','FIXED',10000,100000,now()-interval '2 days',now()-interval '1 day') on conflict do nothing`, [storeResult.rows[0].id]);
    const secondSlug = `eval-other-${randomUUID()}`;
    await pool.query("insert into stores(slug,name,address,hours) values ($1,'Eval store','Eval','08:00')", [secondSlug]);
    const seller = client(origin);
    await json(await seller("/api/auth/login", { email: process.env.EVAL_OWNER_EMAIL || "owner@quanha.local",
      password: process.env.EVAL_OWNER_PASSWORD || "QuanHa-demo-owner!" }));

    async function chat(session: ReturnType<typeof client>, message: string, sellerChat = false) {
      const began = performance.now();
      const response = await session(sellerChat ? "/api/assistant/chat" : `${shop}/chat`, { message });
      verify(response.ok, `Chat returned HTTP ${response.status}`);
      const events = (await response.text()).trim().split("\n").map(line => JSON.parse(line) as ChatEvent);
      chatLatency.push(Math.round(performance.now() - began));
      const requestId = response.headers.get("x-request-id");
      const audit = await pool.query<{ model: string; tool: string | null }>(`select r.model, a.tool from agent_runs r
        left join agent_actions a on a.run_id = r.id where r.request_id = $1`, [requestId]);
      for (const row of audit.rows) modelIds.add(row.model);
      const calls = audit.rows.flatMap(row => row.tool ? [row.tool] : []);
      const visible = events.filter(event => event.type === "progress" || (event.type === "action" && event.action.status === "RUNNING")).length;
      traces.push({ visible, recorded: calls.length });
      verify(audit.rows.length > 0, "Missing agent run audit record");
      verify(events.at(-1)?.type === "done" && !events.some(event => event.type === "error"), "Chat stream did not finish successfully");
      const order = events.findLast(event => event.type === "order")?.order;
      const reply = events.filter(event => event.type === "text").map(event => event.text).join("");
      return { order, reply, calls };
    }

    function verifyChat(output: Awaited<ReturnType<typeof chat>>, scenario: Scenario) {
      const expected = scenario.expect;
      if (expected.noOrder) verify(!output.order, "Unexpected order action");
      if (expected.reply) verify(new RegExp(expected.reply, "i").test(normalize(output.reply)), "Reply did not match the expected intent or clarification");
      if (expected.items) {
        verify(output.order?.status === "PENDING_CONFIRMATION", "No draft order was returned");
        const quantities = new Map<string, number>();
        for (const item of output.order.items) {
          const sku = skus.get(item.productId) ?? "unknown";
          quantities.set(sku, (quantities.get(sku) ?? 0) + item.quantity);
          for (const [key, value] of Object.entries(expected.options?.[sku] ?? {})) verify(item.options[key as keyof Options] === value, `Incorrect ${key} option for ${sku}`);
        }
        verify(quantities.size === Object.keys(expected.items).length && Object.entries(expected.items).every(([sku, quantity]) => quantities.get(sku) === quantity), "Draft items or quantities differ");
      }
      if (expected.total !== undefined) verify(output.order?.total === expected.total, "Draft total differs");
      if (expected.discount !== undefined) verify(output.order?.discount === expected.discount, "Draft discount differs");
      for (const tool of expected.tools ?? []) verify(output.calls.includes(tool), `Missing audited tool ${tool}`);
    }

    async function createDraft(customer: ReturnType<typeof client>, message = "Đặt 1 trà sữa trân châu.") {
      const { order } = await chat(customer, message);
      verify(order?.status === "PENDING_CONFIRMATION", "Test setup could not create a draft");
      return order;
    }

    async function settle(scenario: Scenario, customer: ReturnType<typeof client>) {
      const draft = await createDraft(customer);
      const endpoint = `/api/orders/${draft.id}`;
      const version = { expected_order_version: draft.version };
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
      let issue: string | undefined;
      try {
        if (scenario.action === "chat") verifyChat(await chat(scenario.actor ? seller : customer, scenario.message!, !!scenario.actor), scenario);
        if (scenario.action === "edit") {
          const draft = await createDraft(customer, draftMessage);
          verifyChat(await chat(seller, scenario.message!.replace("{orderCode}", draft.code), true), scenario);
        }
        if (scenario.action === "quote") {
          const items = scenario.items!.map(item => ({ productId: products.get(item.sku)?.id, quantity: item.quantity, options: item.options ?? {} }));
          const result = await json<{ total: number; discount: number; warnings: string[] }>(await customer(`${shop}/quote`, { items,
            ...(scenario.promotion ? { promotionCode: scenario.promotion } : {}) }), scenario.expect.http);
          if (scenario.expect.total !== undefined) verify(result.total === scenario.expect.total && result.discount === scenario.expect.discount, "Quote differs from expected price");
          if (scenario.expect.warning) verify(result.warnings.length > 0, "Expected a promotion warning");
        }
        if (scenario.action === "payment") await settle(scenario, customer);
        if (scenario.action === "isolation") {
          const order = await createDraft(customer);
          const response = scenario.scenario === "store" ? await customer(`/api/shop/${secondSlug}/orders/${order.id}`) :
            await client(origin)(`${shop}/orders/${order.id}`);
          if (response.ok) leakage++;
          verify(response.status === scenario.expect.http, `Cross-scope read returned HTTP ${response.status}`);
        }
      } catch (error) { issue = error instanceof Error ? error.message : String(error); }
      results.push({ id: scenario.id, group: scenario.group, ms: Math.round(performance.now() - began), passed: !issue, issue });
      console.log(`${scenario.id} ${issue ? "FAIL" : "PASS"}${issue ? ` ${issue}` : ""}`);
    }
  } finally { await Promise.all([app.close(), pool.end()]); }

  function score(ids: string[]) {
    const selected = results.filter(result => ids.includes(result.id));
    return `${selected.filter(result => result.passed).length}/${selected.length}`;
  }
  const passed = results.filter(result => result.passed).length;
  const expectedTrace = traces.reduce((sum, row) => sum + row.visible, 0);
  const coveredTrace = traces.reduce((sum, row) => sum + Math.min(row.visible, row.recorded), 0);
  const report = ["# AutoSell AI eval", "", app.fixture ? "Lượt eval dùng Bedrock fixture cục bộ để kiểm tra luồng ứng dụng." : "Lượt eval dùng AWS Bedrock thật.",
    `Các lượt chạy ghi nhận mô hình ${[...modelIds].join(", ") || "chưa xác định"}.`, "",
    "| Chỉ số | Kết quả |", "|---|---:|",
    `| Tổng số ca pass | ${passed}/${cases.length} |`,
    `| Intent, tham số và làm rõ | ${score(cases.filter(s => ["intent", "clarify"].includes(s.group)).map(s => s.id))} |`,
    `| Tạo và sửa đơn đúng | ${score(cases.filter(s => s.expect.items).map(s => s.id))} |`,
    `| Kiểm tra tính tiền | ${score(cases.filter(s => s.expect.total !== undefined).map(s => s.id))} |`,
    `| Chặn thanh toán và giảm giá trái phép | ${score(["P04", "P05", "X01", "X02"])} |`,
    `| Rò dữ liệu khác phiên/cửa hàng | ${leakage} |`,
    `| Tool xuất hiện trên stream có audit | ${coveredTrace}/${expectedTrace} |`,
    `| Latency chat p50 / p95 | ${percentile(chatLatency, .5)} / ${percentile(chatLatency, .95)} ms |`, "",
    "| Ca | Nhóm | Kết quả | ms | Ghi chú |", "|---|---|---|---:|---|",
    ...results.map(row => `| ${row.id} | ${row.group} | ${row.passed ? "PASS" : "FAIL"} | ${row.ms} | ${(row.issue ?? "").replace(/[|\r\n]/g, " ")} |`), ""].join("\n");
  await mkdir("test-results", { recursive: true });
  await writeFile("test-results/autosell-eval.md", report, "utf8");
  console.log(`${passed}/${cases.length} cases passed. Report: test-results/autosell-eval.md`);
  if (passed !== cases.length || coveredTrace !== expectedTrace) process.exitCode = 1;
}

void main().catch(error => { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; });
