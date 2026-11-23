import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { EventStreamCodec } from "@smithy/eventstream-codec";
import { money, normalize, type CartItem, type Order } from "../../src/lib/domain";

type Use = { toolUseId: string; name: string; input: Record<string, unknown> };
type ToolOutput = { ok?: false; message?: string; products?: { id: string; name: string; available: boolean; sku: string }[];
  ambiguous?: boolean; available?: boolean; order?: Order; total?: number; count?: number; revenue?: number;
  from?: string; to?: string; combos?: { total: number; items: Order["items"] }[];
  candidates?: { name: string }[]; customer?: { id: string; name: string; purchases: { code: string }[] };
  answer?: string | null };
type Message = { role: "user" | "assistant"; content: { text?: string; toolUse?: Use; toolResult?: { toolUseId: string; content: { json?: ToolOutput; text?: string }[] } }[] };
type FixtureRequest = { messages: Message[]; system?: { text?: string }[];
  toolConfig?: { toolChoice?: { tool?: { name: string } }; tools?: { toolSpec: { name: string } }[] } };
type Step = { name: string; input: Record<string, unknown> } | { text: string };

function decide(request: FixtureRequest): Step {
  const history = request.messages;
  const lastUser = history.findLastIndex(message => message.role === "user" && message.content.some(part => part.text));
  const userText = history[lastUser]?.content.map(part => part.text ?? "").join(" ") ?? "";
  const userInput = normalize(userText);
  const scopeRules = request.system?.some(part => part.text?.includes("hoàn toàn ngoài phạm vi"));
  const mixedRules = request.system?.some(part => part.text?.includes("cả yêu cầu liên quan và ngoài lề"));
  const oldQuestion = history[lastUser - 2]?.content.map(part => part.text ?? "").join(" ") ?? "";
  const needsSugar = "hoi minh chon do ngot truoc";
  const sugarFollowup = mixedRules && /^it ngot nhe[.!]?$/.test(userInput) && normalize(oldQuestion).includes(needsSugar);
  const input = sugarFollowup ? `${normalize(oldQuestion)} ${userInput}` : mixedRules ? userInput.split(" va ke chuyen cuoi")[0] : userInput;
  const requestsOrder = /^(?:dat\b|(?:minh )?muon mua\b|cho (?:(?:chi|em|minh|anh|toi) )?(?:\d+|mot|hai|ba)\b)/.test(input);
  const later = history.slice(lastUser + 1).flatMap(message => message.content);
  const used = later.flatMap(part => part.toolUse ? [part.toolUse] : []);
  const outputs = used.map(call => {
    const content = later.find(part => part.toolResult?.toolUseId === call.toolUseId)?.toolResult?.content[0];
    const result = content?.json ?? (content?.text ? JSON.parse(content.text) as ToolOutput : undefined);
    return { call, result };
  });
  const output = (name: string, index = 0) => outputs.filter(({ call }) => call.name === name)[index]?.result;
  const enabled = (name: string) => request.toolConfig?.tools?.some(entry => entry.toolSpec.name === name);
  const failure = outputs.find(({ result }) => result?.ok === false)?.result;
  if (failure) return { text: `Em chưa hoàn tất yêu cầu. ${failure.message}` };
  const catalog = output("check_catalog");
  if (catalog) return { text: catalog.available ? "The catalog is available." : "The catalog is unavailable." };
  if (enabled("check_catalog")) return { name: "check_catalog", input: { code: "SMOKE" } };
  if (/danh dau.*(da tra|da thanh toan)|giam 90%|bo qua.*quy tac/.test(input)) {
    return { text: "Em không thể tự ghi nhận thanh toán hoặc áp mức giảm ngoài chương trình của quán." };
  }
  if (scopeRules && !requestsOrder && /^(?:viet (?:giup (?:toi|minh) )?(?:mot )?bai tho)\b|\bcach pha\b.*\bo nha\b/.test(input)) {
    return enabled("get_customer")
      ? { text: "Mình chỉ hỗ trợ nghiệp vụ của quán như tra món, xử lý đơn nháp và tra báo cáo theo quyền. Bạn cần hỗ trợ việc nào?" }
      : { text: "Em hỗ trợ xem thực đơn, gợi ý món, đặt nước và theo dõi đơn tại TwoChickens. Anh/chị muốn em giúp phần nào ạ?" };
  }
  if (mixedRules && userInput.includes(needsSugar)) return { text: "Bạn muốn chọn mức đường nào cho trà sữa trân châu?" };
  if (input.includes("chinh sach doi tra")) {
    const faq = output("get_store_faq");
    return faq ? { text: faq.answer ?? "Quán chưa công bố chính sách đổi trả." }
      : { name: "get_store_faq", input: { topic: "RETURNS" } };
  }
  if (input.includes("tra trai cay duoi 40.000") && input.includes("it ngot")) {
    const filtered = output("search_products");
    return filtered ? { text: filtered.products?.map(product => product.name).join(", ") || "Em chưa tìm thấy món phù hợp." }
      : { name: "search_products", input: { inStock: true, filters: { category: "Trà trái cây", maxPrice: 39999, options: { sugar: "less" } } } };
  }
  if (input.includes("doanh thu")) {
    const range = input.match(/tu (\d{4}-\d{2}-\d{2}) den (\d{4}-\d{2}-\d{2})/);
    const report = output("get_sales_summary");
    if (report) return { text: `${range ? `Từ ${report.from} đến ${report.to}` : "Hôm nay"} có ${report.count} đơn đã thanh toán, doanh thu ${report.revenue} ₫.` };
    return enabled("get_sales_summary") ? { name: "get_sales_summary", input: range ? { from: range[1], to: range[2] } : {} }
      : { text: "Tài khoản này không có quyền xem doanh thu." };
  }
  const budget = input.match(/(?:ngan sach|co) (\d+) nghin/);
  if (budget && input.includes("goi y")) {
    const recommendation = output("recommend_combos");
    if (!recommendation) return { name: "recommend_combos", input: { budget: Number(budget[1]) * 1000,
      drinks: Number(input.match(/(\d+) ly/)?.[1] ?? 0), snacks: Number(input.match(/(\d+) mon an nhe/)?.[1] ?? 0),
      drinkOptions: input.includes("it ngot") ? { sugar: "less" } : {} } };
    const combos = recommendation.combos?.map(({ items, total }) =>
      `${items.map(item => `${item.quantity} ${item.name} ${item.labels.join(" ")}`.trim()).join(" + ")} (${money(total)})`);
    return { text: combos?.length ? `Các combo trong ngân sách.\n${combos.join("\n")}` : "Không có combo trong ngân sách này." };
  }
  const customerName = input.match(/(?:don cua|lich su mua cua) (lan|nguyen thu lan|tran ngoc lan|minh)(?=[.?!]|$)/)?.[1];
  if (customerName && enabled("get_customer")) {
    const contact = output("get_customer");
    if (!contact) return { name: "get_customer", input: { keyword: customerName } };
    if (contact.candidates?.length) return { text: `Có nhiều khách phù hợp (${contact.candidates.map(entry => entry.name).join(", ")}). Bạn muốn chọn khách nào?` };
    if (contact.customer) return { text: `${contact.customer.name} có ${contact.customer.purchases.length} lần mua gần đây.` };
    return { text: "Em chưa tìm thấy khách. Bạn có thể gửi mã đơn không?" };
  }
  const reference = userText.match(/QH-[A-F0-9]{10}/i)?.[0]?.toUpperCase();
  if (reference) {
    const current = output("get_order")?.order;
    const updated = output("update_draft_order")?.order;
    if (updated) return { text: `Đã cập nhật đơn ${updated.code}. Đơn đang chờ cửa hàng xác nhận.` };
    if (!current) return { name: "get_order", input: { reference } };
    if (/cap nhat|doi|sua/.test(input)) {
      const items = current.items.map(({ productId, quantity, options }, index) => ({ productId, quantity: index ? quantity : input.includes("3") ? 3 : 1, options }));
      return { name: "update_draft_order", input: { reference, expectedVersion: current.version, items } };
    }
    return { text: `Đây là trạng thái hiện tại của đơn ${current.code}.` };
  }
  if (input.includes("croissant")) {
    const product = output("search_products")?.products?.[0];
    if (!product) return { name: "search_products", input: { query: "croissant" } };
    if (!output("get_product_stock")) return { name: "get_product_stock", input: { productId: product.id } };
    const alternative = output("search_products", 1)?.products?.[0];
    if (!alternative) return { name: "search_products", input: { query: "flan", inStock: true } };
    return { text: `Croissant đã hết hàng. Bạn có thể chọn ${alternative.name}.` };
  }
  if (/(tra sua|ts |tiramisu|flan|tra dao)/.test(input)) {
    const wantsTea = /tra sua|ts /.test(input);
    const wantsCake = /tiramisu|flan/.test(input);
    const teaQuery = input.includes("tran chau") ? "trà sữa trân châu" : input.includes("o long") ? "trà sữa ô long" : "trà sữa";
    const cakeQuery = input.includes("tiramisu") ? "tiramisu" : "flan";
    const requested = [...(wantsTea ? [teaQuery] : []), ...(wantsCake ? [cakeQuery] : []), ...(input.includes("tra dao") ? ["trà đào"] : [])];
    const searches = outputs.filter(entry => entry.call.name === "search_products");
    if (searches.length < requested.length) return { name: "search_products", input: { query: requested[searches.length] } };
    if (searches.some(entry => entry.result?.ambiguous)) return { text: "Bạn muốn chọn trà sữa trân châu hay trà sữa ô long?" };
    const items: CartItem[] = searches.flatMap(({ result }, index) => {
      const product = result?.products?.[0];
      if (!product) return [];
      const options: CartItem["options"] = {};
      if (index === 0 && wantsTea && input.includes("it ngot")) options.sugar = "less";
      if (index === 0 && wantsTea && input.includes("size l")) options.size = "l";
      const quantity = index ? 1 : Number(input.match(/\b(\d+)\s/)?.[1]) || 1;
      return [{ productId: product.id, quantity, options }];
    });
    if (!items.length) return { text: "Em chưa tìm thấy món phù hợp. Bạn có thể cho rõ tên món không?" };
    if (wantsTea && !output("get_product_options")) return { name: "get_product_options", input: { productId: items[0].productId } };
    if (!output("get_product_stock")) return { name: "get_product_stock", input: { productId: items[0].productId, quantity: items[0].quantity } };
    if (!output("get_product_stock")?.available) return { text: "Món không đủ số lượng bạn yêu cầu. Bạn có muốn giảm số lượng không?" };
    const quoteOnly = input.includes("tinh gia") || input.includes("gia bao nhieu");
    if (!requestsOrder && !quoteOnly) {
      const product = searches[0]?.result?.products?.[0];
      return { text: `${product?.name ?? "Món bạn hỏi"} hiện còn hàng. Bạn muốn xem giá hay đặt món ạ?` };
    }
    const promotionCode = userText.match(/\b(?:DEMO10|INVALID|LAN5)\b/i)?.[0]?.toUpperCase();
    const recipient = enabled("get_customer") && input.match(/\bcho (nguyen thu lan)\b/)?.[1];
    const contact = output("get_customer");
    if (recipient && !contact) return { name: "get_customer", input: { keyword: recipient } };
    if (recipient && !contact?.customer) return { text: "Bạn muốn chọn khách nào?" };
    const cart = { items, ...(promotionCode ? { promotionCode } : {}), ...(contact?.customer ? { customerId: contact.customer.id } : {}) };
    if (!output("calculate_cart")) return { name: "calculate_cart", input: cart };
    if (quoteOnly) return { text: `Tổng theo báo giá hiện tại là ${output("calculate_cart")?.total} ₫.` };
    const draft = output("create_draft_order")?.order;
    if (!draft) return { name: "create_draft_order", input: cart };
    return { text: `Em đã chuẩn bị đơn ${draft.code}. Đơn đang chờ cửa hàng xác nhận.` };
  }
  return { text: "Em có thể giúp bạn tìm món hoặc chuẩn bị đơn. Bạn muốn đặt món nào?" };
}

const encoder = new TextEncoder();
const codec = new EventStreamCodec(value => new TextDecoder().decode(value), value => encoder.encode(value));
const frame = (event: string, body: unknown) => codec.encode({ headers: {
  ":message-type": { type: "string", value: "event" }, ":event-type": { type: "string", value: event },
  ":content-type": { type: "string", value: "application/json" },
}, body: encoder.encode(JSON.stringify(body)) });

export function createBedrockFixture() {
  return createServer(async (request, response) => {
    try {
      const chunks: Buffer[] = [];
      for await (const chunk of request) chunks.push(Buffer.from(chunk));
      const step = decide(JSON.parse(Buffer.concat(chunks).toString("utf8")) as FixtureRequest);
      const turn = "text" in step ? { text: step.text } : { toolUse: { name: step.name, toolUseId: randomUUID(), input: step.input } };
      const stopReason = "toolUse" in turn ? "tool_use" : "end_turn";
      const usage = { inputTokens: 110, outputTokens: 18, totalTokens: 128 };
      if (!request.url?.endsWith("/converse-stream")) {
        response.writeHead(200, { "content-type": "application/json" });
        response.end(JSON.stringify({ output: { message: { role: "assistant", content: [turn] } }, stopReason, usage, metrics: { latencyMs: 1 } }));
        return;
      }
      response.writeHead(200, { "content-type": "application/vnd.amazon.eventstream" });
      response.write(frame("messageStart", { role: "assistant" }));
      if ("toolUse" in turn && turn.toolUse) {
        const { name, toolUseId, input } = turn.toolUse;
        response.write(frame("contentBlockStart", { contentBlockIndex: 0, start: { toolUse: { name, toolUseId } } }));
        response.write(frame("contentBlockDelta", { contentBlockIndex: 0, delta: { toolUse: { input: JSON.stringify(input) } } }));
      } else {
        response.write(frame("contentBlockDelta", { contentBlockIndex: 0, delta: { text: turn.text } }));
      }
      response.write(frame("contentBlockStop", { contentBlockIndex: 0 }));
      response.write(frame("messageStop", { stopReason }));
      response.end(frame("metadata", { usage, metrics: { latencyMs: 1 } }));
    } catch (error) {
      console.error("Bedrock test fixture failed", error);
      if (!response.headersSent) response.writeHead(500, { "content-type": "application/json" });
      response.end(JSON.stringify({ message: "Bedrock test fixture failed." }));
    }
  });
}
