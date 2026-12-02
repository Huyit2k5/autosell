import { randomUUID } from "node:crypto";
import { tool, type ToolSet } from "ai";
import { z } from "zod";
import { cartItemFromOrder, CATEGORIES, localDate, MAX_TOPPINGS, normalize } from "../../lib/domain";
import { estimateNutrition, nutritionBreakdown, type NutritionEstimate } from "../../lib/nutrition";
import { searchProducts } from "../../lib/product-search";
import { accountOf, addNote, recentOrders } from "../accounts";
import { catalog, ingredientList, storeFaq } from "../catalog";
import { getCustomer } from "../customers";
import { latestChatOrder, saveDraft, type ChatActor, type DraftQuote } from "../drafts";
import { AppError } from "../errors";
import { applicablePromotions, getOrder, quoteCart, salesReport, type PromotionCustomer } from "../orders";
import { configureProduct, configureToppings } from "../pricing";
import { recommendCombos } from "../recommendations";
import { cart, customerName, day, faqTopic, options, productInput, promotionCode, toppingCodes, uuid } from "../validation";
import { allowedTools, type AgentTool } from "./policies";

const reference = z.union([uuid, z.string().regex(/^QH-[0-9A-F]{10}$/)]);
const productId = z.strictObject({ productId: uuid });
const lineNumber = z.number().int().min(1).max(30).describe("Vị trí dòng trong items của đơn vừa đọc, đếm từ 1");
const quantityChange = z.strictObject({
  lineNumber,
  quantity: z.number().int().min(1).max(50).describe("Số lượng cuối cùng của dòng sau khi chỉnh"),
});
const toppingChange = z.strictObject({ lineNumber, toppings: toppingCodes.describe("Danh sách topping gọi thêm sau khi sửa, gồm phần cần giữ. [] bỏ hết topping gọi thêm.") });
const unitPrice = z.number().int().min(0).max(100000000);
const productFilters = z.strictObject({ category: z.enum(CATEGORIES).optional(), minPrice: unitPrice.optional(),
  maxPrice: unitPrice.optional(), maxKcal: z.number().int().min(0).max(20000).optional().describe("Giới hạn kcal mỗi phần đã gồm topping, tính cả giá trị bằng ngưỡng."),
  options: options.optional(), toppings: toppingCodes.optional() })
  .refine(({ minPrice, maxPrice }) => minPrice === undefined || maxPrice === undefined || minPrice <= maxPrice,
    "Giá thấp nhất phải nhỏ hơn hoặc bằng giá cao nhất.");

// A new drink gets the same sugar and ice choices as the demo menu; size and recipe can be added later on the Products page.
const DRINK_GROUPS = [
  { code: "sugar" as const, defaultChoice: "normal", choices: [{ code: "normal", label: "Ngọt bình thường", extra: 0 }, { code: "less", label: "Ít ngọt", extra: 0 }, { code: "none", label: "Không thêm đường", extra: 0 }] },
  { code: "ice" as const, defaultChoice: "normal", choices: [{ code: "normal", label: "Đá bình thường", extra: 0 }, { code: "less", label: "Ít đá", extra: 0 }, { code: "none", label: "Không đá", extra: 0 }] },
];
const owns = (actor: ChatActor) => actor.kind === "SELLER" && actor.role === "OWNER";

export type ToolObserver = (name: AgentTool, callId: string, input: unknown, run: () => Promise<unknown>) => Promise<unknown>;
export type MenuNutritionSearch = { maxKcal: number; maxPrice?: number; topping?: { label: string; compare: boolean } };
export type NutritionComparison = { label: string; price: number; estimate: NutritionEstimate; withinLimits: boolean };

export function createTools(actor: ChatActor, conversationId: string, requestId: string, observe: ToolObserver,
  captureQuote?: (quote?: DraftQuote) => void, nutritionSearch?: MenuNutritionSearch) {
  const selectedCustomer = uuid.optional().describe("ID khách đã được xác định qua get_customer");
  const guestDraft = z.strictObject({
    items: cart.describe("Giỏ đầy đủ. Tách mỗi cấu hình thành một dòng. Dùng options cho size, đường và đá, toppings cho mã phần gọi thêm trên mỗi ly. Backend điền mặc định cho phần còn thiếu."),
    promotionCode: promotionCode.nullable().optional(),
    customerName: customerName.optional().describe("Tên nhận đồ nếu người dùng đã cung cấp"),
    note: z.string().trim().max(200).optional(),
  });
  const draftInput = actor.kind === "SELLER"
    ? guestDraft.extend({ customerId: selectedCustomer })
    : guestDraft;
  const promotionInput = actor.kind === "SELLER"
    ? z.strictObject({ items: cart, customerId: selectedCustomer })
    : z.strictObject({ items: cart, customerName: customerName.optional().describe("Tên nhận đồ do khách cung cấp trong phiên này, nếu có") });
  function pricingCustomer(input: { customerId?: string; customerName?: string }): PromotionCustomer | undefined {
    if (actor.kind === "CUSTOMER") return { guestHash: actor.guestHash, customerName: input.customerName };
    if (input.customerId) return { customerId: input.customerId };
  }
  function define<S extends z.ZodType>(name: AgentTool, description: string, schema: S, action: (input: z.output<S>) => Promise<unknown>) {
    return tool({ description, inputSchema: schema, execute: (input, { toolCallId }) => observe(name, toolCallId, input, () => action(schema.parse(input))) });
  }
  async function product(id: string) {
    const [match] = await catalog(actor.storeId, { ids: [id], recipe: true });
    if (!match) throw new AppError(404, "Không tìm thấy món đang bán.");
    return match;
  }
  const tools = {
    search_products: define("search_products", "Tìm theo tên, SKU hoặc từ viết tắt. Bỏ query khi lọc nhóm món, giá VND, kcal, tùy chọn hoặc topping. Giá và kcal mỗi phần gồm phụ thu được chọn. maxKcal chỉ giữ món có ước tính đủ dữ liệu. Dùng inStock=true để lọc còn hàng. Nếu ambiguous=true, hỏi lại.",
      z.strictObject({ query: z.string().trim().max(100).optional(), inStock: z.boolean().optional(),
        filters: productFilters.optional(), limit: z.number().int().min(1).max(10).optional() }),
      async ({ query = "", inStock, filters, limit }) => {
        const menu = await catalog(actor.storeId);
        const { category, minPrice, options: requested } = filters ?? {};
        const maxPrice = nutritionSearch?.maxPrice === undefined ? filters?.maxPrice : Math.min(nutritionSearch.maxPrice, filters?.maxPrice ?? Infinity);
        const maxKcal = nutritionSearch ? Math.min(nutritionSearch.maxKcal, filters?.maxKcal ?? Infinity) : filters?.maxKcal;
        const target = nutritionSearch?.topping;
        const useConfiguredPrice = requested !== undefined || filters?.toppings !== undefined || minPrice !== undefined || maxPrice !== undefined || maxKcal !== undefined;
        const filtered = menu.flatMap(product => {
          if ((inStock || nutritionSearch) && product.stock <= 0 || category && product.category !== category) return [];
          const configuration = useConfiguredPrice ? configureProduct(product, requested ?? {}) : undefined;
          if (configuration?.error) return [];
          const targetTopping = target && product.toppings?.find(topping => normalize(topping.label) === target.label
            || topping.code.replaceAll("-", " ") === target.label);
          if (target && !target.compare && !targetTopping) return [];
          const toppings = target ? !target.compare && targetTopping ? [targetTopping.code] : undefined : filters?.toppings;
          const additions = configureToppings(product, toppings);
          if (additions.error) return [];
          const price = (configuration?.unitPrice ?? product.price) + additions.extra;
          if (price < (minPrice ?? 0) || price > (maxPrice ?? Infinity)) return [];
          const estimate = estimateNutrition(product, configuration?.options, toppings);
          if (maxKcal !== undefined && (!estimate || estimate.kcal > maxKcal)) return [];
          let comparison: NutritionComparison | undefined;
          if (target?.compare && targetTopping) {
            const extraToppings = [targetTopping.code];
            const extra = configureToppings(product, extraToppings);
            const estimateWithTopping = estimateNutrition(product, configuration?.options, extraToppings);
            if (!extra.error && estimateWithTopping) {
              const priceWithTopping = price + extra.extra;
              comparison = { label: targetTopping.label, price: priceWithTopping, estimate: estimateWithTopping,
                withinLimits: estimateWithTopping.kcal <= (maxKcal ?? Infinity) && priceWithTopping <= (maxPrice ?? Infinity) };
            }
          }
          return [{ ...product, price, estimate, selectedOptions: configuration?.options, optionLabels: configuration?.labels,
            toppingLabels: toppings?.length ? additions.toppingDetails.map(item => item.label) : undefined, comparison }];
        });
        const matches = searchProducts(filtered, query, limit);
        return { ambiguous: matches.ambiguous, products: matches.products.map(({ id, sku, name, price, stock, category, flavor, selectedOptions, optionLabels, toppingLabels, estimate, comparison }) => ({
          id, sku, name, price, category, flavor: flavor || undefined, selectedOptions, optionLabels, toppingLabels, estimate, comparison,
          available: stock > 0, ...(actor.kind === "SELLER" ? { stock } : {}),
        })) };
      }),
    get_product_options: define("get_product_options", "Đọc mặc định, mã tùy chọn, topping dùng được và thành phần đã xác minh của một món.", productId,
      async ({ productId }) => {
        const item = await product(productId);
        const { id, name, groups, toppings, maxToppings, includedToppings, flavor, ingredients } = item;
        return { id, name, groups, toppings: toppings ?? [], maxToppings: maxToppings ?? MAX_TOPPINGS, includedToppings: includedToppings ?? [],
          flavor: flavor || undefined, ingredients: ingredients || undefined, defaultNutrition: estimateNutrition(item) };
      }),
    get_nutrition_breakdown: define("get_nutrition_breakdown", "Giải thích kcal của một cấu hình món: kcal từng nguyên liệu trong công thức và từng topping gọi thêm. Chỉ dùng khi được hỏi calo gồm những gì. Lọc theo kcal dùng search_products, tổng giỏ dùng calculate_cart.",
      z.strictObject({ productId: uuid, options: options.optional(), toppings: toppingCodes.optional() }),
      async ({ productId, options, toppings }) => {
        const item = await product(productId);
        const configuration = configureProduct(item, options ?? {});
        if (configuration.error) throw new AppError(422, "Lựa chọn không hợp lệ cho món này.");
        if (configureToppings(item, toppings).error) throw new AppError(422, "Topping không hợp lệ cho món này.");
        const known = new Map((await ingredientList(actor.storeId)).map(row => [row.code, row]));
        const { estimate, lines, toppings: extra } = nutritionBreakdown(item, known, configuration.options, toppings);
        return { id: item.id, name: item.name, options: configuration.options, kcal: estimate?.kcal, source: estimate?.source,
          // Customers get the calories per ingredient; portion weights stay with the shop.
          ingredients: lines?.map(({ name, grams, kcal }) => ({ name, kcal, ...(actor.kind === "SELLER" ? { grams } : {}) })),
          toppings: extra,
          note: lines ? undefined : estimate ? "Món chưa khai báo công thức, chỉ có tổng kcal." : "Chưa có số liệu calo cho cấu hình này." };
      }),
    get_product_stock: define("get_product_stock", "Kiểm tra món có đủ tồn cho số lượng yêu cầu; với khách chỉ trả có/không.",
      z.strictObject({ productId: uuid, quantity: z.number().int().min(1).max(50).optional() }),
      async ({ productId, quantity = 1 }) => {
        const { id, name, stock } = await product(productId);
        return { id, name, available: stock >= quantity, ...(actor.kind === "SELLER" ? { stock } : {}) };
      }),
    get_applicable_promotions: define("get_applicable_promotions", "Liệt kê các mã phù hợp với giỏ hàng và khách đã xác định trong cửa hàng. Người bán có thể truyền customerId do get_customer trả về.",
      promotionInput, async ({ items, ...identity }) => applicablePromotions(actor.slug, items, pricingCustomer(identity))),
    calculate_cart: define("calculate_cart", "Tính giá và kcal theo giỏ, chỉ đọc. nutrition.lines là kcal mỗi phần theo thứ tự items, null là thiếu dữ liệu; nutrition.total là tổng giỏ nếu đủ. Mỗi dòng có productId đã tra, quantity, options và toppings gọi thêm. Tách cấu hình khác nhau.",
      promotionInput.extend({ promotionCode: promotionCode.optional(), note: guestDraft.shape.note }),
      async ({ items, promotionCode, note, ...identity }) => {
        const { quote, ...result } = await quoteCart(actor.slug, items, promotionCode, pricingCustomer(identity));
        captureQuote?.(result.accepting && !result.warnings.length ? { total: result.total,
          cart: { items: result.items.map(cartItemFromOrder), ...identity, note, promotionCode, expectedQuote: quote } } : undefined);
        return result;
      }),
    get_store_faq: define("get_store_faq", "Đọc thông tin công khai đã cấu hình của quán về nhận tại quầy (PICKUP), giờ mở cửa (HOURS), giao hàng (DELIVERY), đổi trả (RETURNS), thanh toán (PAYMENT). Khi answer=null, báo quán chưa công bố chính sách.",
      z.strictObject({ topic: faqTopic }), ({ topic }) => storeFaq(actor.storeId, topic)),
    recommend_combos: define("recommend_combos", "Tư vấn tối đa 3 combo còn hàng theo ngân sách VND và số đồ uống, bánh. drinkToppings áp dụng cho mọi ly nếu khách yêu cầu. Giá gồm phụ thu và chưa áp khuyến mãi. Chỉ đọc dữ liệu.",
      z.strictObject({ budget: z.number().int().min(1).max(100000000), drinks: z.number().int().min(0).max(10),
        snacks: z.number().int().min(0).max(10), drinkOptions: options.optional(), drinkToppings: toppingCodes.optional() })
        .refine(input => input.drinks + input.snacks > 0, "Cần ít nhất một ly nước hoặc món ăn nhẹ."),
      input => recommendCombos(actor.storeId, input)),
    create_draft_order: define("create_draft_order", `Ghi đơn nháp ngay khi có yêu cầu đặt rõ món và số lượng. Tự điền tùy chọn mặc định, kiểm tra tồn, kiểm mã và tính tổng. ${actor.kind === "CUSTOMER"
      ? "Đơn ở trạng thái CUSTOMER_DRAFT. Khách duyệt rồi bấm Gửi đơn cho quán trên thẻ đơn."
      : "Đơn mới ở trạng thái chờ xác nhận."}`,
      draftInput, async input => ({ order: await saveDraft(actor, conversationId, requestId, input) })),
    set_cart: define("set_cart", "Đặt giỏ hàng của khách trên trang giỏ hàng, KHÔNG tạo đơn. Gửi toàn bộ giỏ sau khi thêm, sửa hoặc bỏ món, gồm cả các dòng đang có trong giỏ hiện tại. Tách mỗi cấu hình thành một dòng. Dùng options cho size, đường và đá, toppings cho mã phần gọi thêm trên mỗi ly. Giao diện sẽ chuyển khách sang giỏ hàng để họ kiểm tra và tự gửi đơn.",
      z.strictObject({ items: cart }), async ({ items }) => {
        const result = await quoteCart(actor.slug, items, undefined, pricingCustomer({}));
        return { cart: items, lines: result.items, total: result.total, accepting: result.accepting, warnings: result.warnings };
      }),
    remember_preference: define("remember_preference", "Lưu một điều khách dặn về khẩu vị hoặc thói quen lâu dài (ví dụ \"ít ngọt\", \"không uống đồ có sữa\", \"dị ứng đậu phộng\") để lần sau nhớ. Chỉ gọi khi khách tự nói điều đó hoặc nhờ nhớ, mỗi lần một ý ngắn viết ở ngôi thứ ba. Nếu ý mới mâu thuẫn hoặc thay thế ghi nhớ cũ trong khối “Điều khách đã dặn em nhớ”, đưa id ghi nhớ cũ vào replaces để xóa chúng trong cùng lần lưu. Chỉ khách đã đăng nhập mới lưu được.",
      z.strictObject({ note: z.string().trim().min(3).max(120).describe("Một ý ngắn, ví dụ: Không uống đồ có sữa"),
        replaces: z.array(uuid).max(5).optional().describe("id các ghi nhớ cũ bị ý mới thay thế") }), async ({ note, replaces }) => {
        if (actor.kind !== "CUSTOMER") throw new AppError(403, "Chỉ khách mới có ghi nhớ sở thích.");
        const account = await accountOf(actor.storeId, actor.guestHash);
        if (!account) throw new AppError(403, "Khách chưa đăng nhập nên chưa lưu được. Mời khách đăng nhập ở trang Tài khoản.");
        return addNote(account.id, note, replaces);
      }),
    list_my_orders: define("list_my_orders", "Liệt kê tối đa 10 đơn đã đặt của khách đã đăng nhập, đơn mới nhất xếp đầu tiên (mã, trạng thái, tổng tiền, món). Dùng khi khách hỏi về đơn hoặc món đã uống trước đây. Muốn xem chi tiết một đơn thì dùng get_order với mã đơn.",
      z.strictObject({}), async () => {
        if (actor.kind !== "CUSTOMER") throw new AppError(403, "Chỉ khách mới xem được đơn của mình ở đây.");
        const account = await accountOf(actor.storeId, actor.guestHash);
        if (!account) throw new AppError(403, "Khách chưa đăng nhập nên em chưa xem được lịch sử đơn. Mời khách đăng nhập ở trang Tài khoản.");
        return { orders: await recentOrders(actor.storeId, account.id) };
      }),
    update_draft_order: define("update_draft_order", "Sửa đơn nháp theo mã và phiên bản từ get_order. Chọn quantityChange để đổi số lượng một dòng, toppingChange để đổi topping một dòng, hoặc items để sửa cả giỏ. Đổi một dòng giữ mọi lựa chọn khác. Khi gửi items, bỏ qua promotionCode để giữ mã hoặc dùng null để bỏ mã.",
      draftInput.extend({ reference, expectedVersion: z.number().int().min(1), items: cart.optional(),
        quantityChange: quantityChange.optional(), toppingChange: toppingChange.optional() }),
      async ({ reference, expectedVersion, items, quantityChange, toppingChange, ...details }) => {
        const target = { reference, expectedVersion };
        const lineChange = quantityChange ?? toppingChange;
        if (lineChange && !(quantityChange && toppingChange) && !items && !Object.keys(details).length) {
          return { order: await saveDraft(actor, conversationId, requestId, { lineChange }, target) };
        }
        if (items && !lineChange) return { order: await saveDraft(actor, conversationId, requestId, { ...details, items }, target) };
        throw new AppError(422, "Chọn một cách sửa dòng món hoặc gửi lại toàn bộ giỏ.");
      }),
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
    propose_stock_change: define("propose_stock_change", "Chỉ dành cho chủ quán. Đề xuất đổi tồn kho một món, KHÔNG ghi gì: chủ quán phải bấm Xác nhận trên thẻ đề xuất. Dùng delta (dương là nhập thêm, âm là trừ bớt) hoặc setTo (tồn mới sau khi kiểm kho), chỉ một trong hai. Lấy productId từ search_products.",
      z.strictObject({ productId: uuid, delta: z.number().int().min(-10000).max(10000).optional(), setTo: z.number().int().min(0).max(100000).optional(),
        reason: z.string().trim().min(2).max(200).optional() })
        .refine(input => (input.delta === undefined) !== (input.setTo === undefined), "Chỉ nhập delta hoặc setTo."),
      async ({ productId, delta, setTo, reason }) => {
        if (!owns(actor)) throw new AppError(403, "Chỉ chủ quán được chỉnh tồn kho.");
        const { id, name, stock } = await product(productId);
        const change = delta ?? setTo! - stock;
        if (change === 0) throw new AppError(422, `${name} đã đúng ${stock} ly, không cần chỉnh.`);
        if (stock + change < 0 || stock + change > 100000) throw new AppError(422, "Tồn sau điều chỉnh phải từ 0 đến 100.000 ly.");
        return { proposal: { kind: "STOCK", productId: id, name, stock, delta: change, reason: reason ?? (change > 0 ? "Nhập thêm qua trợ lý" : "Điều chỉnh qua trợ lý") },
          note: "Chưa ghi gì. Báo chủ quán bấm Xác nhận trên thẻ đề xuất." };
      }),
    propose_new_product: define("propose_new_product", "Chỉ dành cho chủ quán. Đề xuất thêm một món mới vào menu, KHÔNG ghi gì: chủ quán phải bấm Xác nhận trên thẻ đề xuất. Cần tên, nhóm món và giá VND; mô tả và số lượng nhập đầu là tùy chọn. Đồ uống có sẵn lựa chọn đường và đá. Nếu món đã có, công cụ báo lỗi: đề xuất chỉnh tồn thay vì thêm mới.",
      z.strictObject({ name: z.string().trim().min(2).max(80), category: z.enum(CATEGORIES), price: z.number().int().min(1000).max(10000000),
        description: z.string().trim().max(240).optional(), initialStock: z.number().int().min(0).max(1000).optional() }),
      async ({ name, category, price, description, initialStock }) => {
        if (!owns(actor)) throw new AppError(403, "Chỉ chủ quán được thêm món.");
        const existing = (await catalog(actor.storeId, { includeHidden: true })).find(row => normalize(row.name) === normalize(name));
        if (existing) throw new AppError(409, `Món "${existing.name}" đã có trong menu.`);
        const sku = `AI-${randomUUID().slice(0, 6).toUpperCase()}`;
        const payload = productInput.parse({ sku, name, description: description ?? "", category, price, active: true, image: "",
          groups: category === "Bánh ngọt" ? [] : DRINK_GROUPS });
        return { proposal: { kind: "PRODUCT", name, category, price, description: payload.description, sku, initialStock: initialStock ?? 0, payload },
          note: "Chưa ghi gì. Báo chủ quán bấm Xác nhận trên thẻ đề xuất." };
      }),
  } satisfies Record<AgentTool, unknown>;
  return Object.fromEntries(allowedTools(actor).map(name => [name, tools[name]])) as ToolSet;
}
