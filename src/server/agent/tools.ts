import { tool, type ToolSet } from "ai";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { localDate } from "../../lib/domain";
import { searchProducts } from "../../lib/product-search";
import { catalog } from "../catalog";
import { getCustomer } from "../customers";
import { db } from "../db";
import { latestChatOrder, saveDraft, type ChatActor } from "../drafts";
import { AppError } from "../errors";
import { getOrder, quoteCart, salesReport } from "../orders";
import { promotionAmount } from "../pricing";
import { recommendCombos } from "../recommendations";
import { promotions } from "../schema";
import { cart, cartQuote, day, options, promotionCode, uuid } from "../validation";
import { allowedTools, type AgentTool } from "./policies";

const reference = z.union([uuid, z.string().regex(/^QH-[0-9A-F]{10}$/)]);
const productId = z.strictObject({ productId: uuid });

export type ToolObserver = (name: AgentTool, callId: string, input: unknown, run: () => Promise<unknown>) => Promise<unknown>;

export function createTools(actor: ChatActor, conversationId: string, requestId: string, observe: ToolObserver) {
  const guestDraft = z.strictObject({
    items: cart, promotionCode: promotionCode.nullable().optional(),
    customerName: z.string().trim().min(1).max(60).optional(), note: z.string().trim().max(200).optional(),
  });
  const draftInput = actor.kind === "SELLER"
    ? guestDraft.extend({ customerId: uuid.optional().describe("ID khách đã được xác định qua get_customer") })
    : guestDraft;
  function define<S extends z.ZodType>(name: AgentTool, description: string, schema: S, action: (input: z.output<S>) => Promise<unknown>) {
    return tool({ description, inputSchema: schema, execute: (input, { toolCallId }) => observe(name, toolCallId, input, () => action(schema.parse(input))) });
  }
  async function product(id: string) {
    const [match] = await catalog(actor.storeId, { ids: [id] });
    if (!match) throw new AppError(404, "Không tìm thấy món đang bán.");
    return match;
  }
  const tools = {
    search_products: define("search_products", "Tìm món đang bán theo tên hoặc SKU, hỗ trợ từ viết tắt. Nếu ambiguous=true, hỏi khách chọn ứng viên.",
      z.strictObject({ query: z.string().trim().max(100), inStock: z.boolean().optional(), limit: z.number().int().min(1).max(10).optional() }),
      async ({ query, inStock, limit }) => {
        const menu = await catalog(actor.storeId);
        const matches = searchProducts(inStock ? menu.filter(item => item.stock > 0) : menu, query, limit);
        return { ambiguous: matches.ambiguous, products: matches.products.map(({ id, sku, name, price, stock, category }) => ({
          id, sku, name, price, category, available: stock > 0, ...(actor.kind === "SELLER" ? { stock } : {}),
        })) };
      }),
    get_product_options: define("get_product_options", "Đọc mã và phụ thu của tùy chọn hợp lệ cho một món.", productId,
      async ({ productId }) => { const { id, name, groups } = await product(productId); return { id, name, groups }; }),
    get_product_stock: define("get_product_stock", "Kiểm tra món có đủ tồn cho số lượng yêu cầu; với khách chỉ trả có/không.",
      z.strictObject({ productId: uuid, quantity: z.number().int().min(1).max(50).optional() }),
      async ({ productId, quantity = 1 }) => {
        const { id, name, stock } = await product(productId);
        return { id, name, available: stock >= quantity, ...(actor.kind === "SELLER" ? { stock } : {}) };
      }),
    get_applicable_promotions: define("get_applicable_promotions", "Liệt kê các mã giảm giá đang có hiệu lực và mức giảm của giỏ hàng.",
      z.strictObject({ items: cart }), async ({ items }) => {
        const quote = await quoteCart(actor.slug, items);
        const active = await db.select().from(promotions).where(and(eq(promotions.storeId, actor.storeId), eq(promotions.isActive, true)))
          .orderBy(asc(promotions.code)).limit(100);
        const now = new Date();
        return { subtotal: quote.subtotal, promotions: active.map(offer => ({ code: offer.code, discount: promotionAmount(offer, quote.subtotal, now) }))
          .filter(offer => offer.discount > 0) };
      }),
    calculate_cart: define("calculate_cart", "Tính giá giỏ bằng backend. Chỉ dùng mã khuyến mãi và mã tùy chọn đã xác minh.", cartQuote,
      async ({ items, promotionCode }) => {
        const { quote: _, ...result } = await quoteCart(actor.slug, items, promotionCode);
        return result;
      }),
    recommend_combos: define("recommend_combos", "Tư vấn tối đa 3 combo còn hàng theo ngân sách VND và số lượng đồ uống, bánh. Giá chưa áp khuyến mãi. Mã tùy chọn đồ uống thường dùng: size m/l, sugar và ice normal/less/none. Chỉ đọc dữ liệu, không đặt món.",
      z.strictObject({ budget: z.number().int().min(1).max(100000000), drinks: z.number().int().min(0).max(10),
        snacks: z.number().int().min(0).max(10), drinkOptions: options.optional() })
        .refine(input => input.drinks + input.snacks > 0, "Cần ít nhất một ly nước hoặc món ăn nhẹ."),
      input => recommendCombos(actor.storeId, input)),
    create_draft_order: define("create_draft_order", "Tạo đơn chờ cửa hàng xác nhận khi người dùng đã yêu cầu đặt món và giỏ rõ ràng.",
      draftInput, async input => ({ order: await saveDraft(actor, conversationId, requestId, input) })),
    update_draft_order: define("update_draft_order", "Thay toàn bộ giỏ của đơn đang chờ xác nhận, có mã đơn và phiên bản vừa đọc. Bỏ mã giảm giá bằng null.",
      draftInput.extend({ reference, expectedVersion: z.number().int().min(1) }),
      async ({ reference, expectedVersion, ...input }) => ({ order: await saveDraft(actor, conversationId, requestId, input, { reference, expectedVersion }) })),
    get_order: define("get_order", "Đọc một đơn theo mã hoặc UUID. Bỏ mã để đọc đơn gần nhất của hội thoại này.",
      z.strictObject({ reference: reference.optional() }), async ({ reference }) => ({ order: reference ?
        await getOrder(actor.storeId, reference, actor.kind === "CUSTOMER" ? actor.guestHash : undefined,
          actor.kind === "CUSTOMER" ? conversationId : undefined) : await latestChatOrder(actor, conversationId) })),
    get_customer: define("get_customer", "Chỉ dành cho người bán. Tìm khách theo một trong các trường: tên, ID đã biết hoặc mã đơn mà người bán cung cấp. Nếu trùng tên, hỏi lại trước khi xem lịch sử hoặc đặt món. Với một khách, trả về tối đa 5 lần mua đã thanh toán.",
      z.strictObject({ keyword: z.string().trim().min(1).max(60).optional(), customerId: uuid.optional(),
        orderCode: z.string().trim().toUpperCase().regex(/^QH-[0-9A-F]{10}$/).optional() })
        .refine(input => [input.keyword, input.customerId, input.orderCode].filter(Boolean).length === 1,
          "Chỉ nhập một trong tên, ID khách hoặc mã đơn."),
      async input => {
        if (actor.kind !== "SELLER") throw new AppError(403, "Chỉ người bán được tra cứu khách.");
        return getCustomer(actor.storeId, input);
      }),
    get_sales_summary: define("get_sales_summary", "Đọc số đơn đã thanh toán và doanh thu theo giờ Việt Nam. Dùng date cho một ngày, hoặc cả from và to (YYYY-MM-DD, gồm cả hai ngày). Bỏ tất cả các ngày để xem hôm nay.",
      z.strictObject({ date: day.optional(), from: day.optional(), to: day.optional() })
        .refine(({ date, from, to }) => !from && !to || Boolean(!date && from && to && from <= to),
          "Dùng một ngày hoặc nhập đủ khoảng ngày theo thứ tự từ sớm đến muộn."),
      async ({ date, from, to }) => {
        if (actor.kind !== "SELLER" || actor.role !== "OWNER") throw new AppError(403, "Chỉ chủ quán được xem báo cáo.");
        const start = from ?? date ?? localDate();
        const report = await salesReport(actor.storeId, start, to ?? start);
        return from ? report : { ...report, date: start };
      }),
  } satisfies Record<AgentTool, unknown>;
  return Object.fromEntries(allowedTools(actor).map(name => [name, tools[name]])) as ToolSet;
}
