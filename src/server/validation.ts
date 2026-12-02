import { z } from "zod";
import { CATEGORIES, MAX_TOPPINGS, STATUSES } from "../lib/domain";

export const uuid = z.uuid();
const group = z.enum(["size", "sugar", "ice"]);
const key = z.string().min(1).max(24).regex(/^[a-z0-9-]+$/);
const amount = z.number().int().min(0).max(10000000);
const kcal = z.number().int().min(0).max(5000);
const portion = z.number().min(0).max(2000);
export const ingredientInput = z.strictObject({
  code: key, name: z.string().trim().min(2).max(60), kcalPer100: z.number().int().min(0).max(1000), source: z.enum(["recipe", "demo"]),
});
export const options = z.partialRecord(group, key);
export const toppingCodes = z.array(key).max(MAX_TOPPINGS)
  .refine(codes => new Set(codes).size === codes.length, "Mỗi loại topping thêm tối đa một phần trên mỗi ly.");
export const toppingAvailability = z.strictObject({ code: key, available: z.boolean() });
export const cart = z.array(z.strictObject({
  productId: uuid,
  quantity: z.number().int().min(1).max(50),
  options,
  toppings: toppingCodes.optional().describe("Mã các topping gọi thêm cho mỗi ly của dòng này. Bỏ qua nếu dùng công thức mặc định."),
})).min(1).max(30);
export const promotionCode = z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{1,24}$/);
export const customerName = z.string().trim().min(1).max(60);
export const cartQuote = z.strictObject({ items: cart, promotionCode: promotionCode.optional() });
const promotionTime = z.iso.datetime({ offset: true }).transform(value => new Date(value));
export const promotionSettings = z.strictObject({
  code: promotionCode, customerId: uuid.nullable().default(null), type: z.enum(["FIXED", "PERCENT"]),
  value: z.number().int().min(1).max(100000000), minSpend: z.number().int().min(0).max(100000000).default(0),
  startAt: promotionTime, endAt: promotionTime, isActive: z.boolean().default(true),
}).refine(offer => offer.startAt < offer.endAt && (offer.type !== "PERCENT" || offer.value <= 100),
  "Kiểm tra lại thời hạn và mức giảm của khuyến mãi.");
export const checkout = z.object({
  items: cart, quote: z.string().regex(/^[a-f0-9]{64}$/), requestKey: uuid,
  promotionCode: promotionCode.optional(),
  customerName, note: z.string().trim().max(200).default(""),
});
export const credentials = z.object({ email: z.email().max(254), password: z.string().min(1).max(200) });
export const accountRegister = z.strictObject({ name: customerName, email: z.email().max(254), password: z.string().min(8).max(200) });
export const forgetNote = z.strictObject({ noteId: uuid });
export const accountSignIn = z.strictObject({ email: z.email().max(254), password: z.string().min(1).max(200) });
export const transition = z.object({
  to: z.enum(["CONFIRMED", "PREPARING", "READY", "COMPLETED", "CANCELLED"]),
  version: z.number().int().min(1),
  reason: z.string().trim().max(200).optional(),
}).refine(value => value.to !== "CANCELLED" || !!value.reason, "Vui lòng nhập lý do hủy.");
// cart is the customer's current cart page, so the agent edits it instead of overwriting it blindly.
// conversationId continues an older session; newSession starts one. With neither, the latest session continues.
export const chatMessage = z.strictObject({ message: z.string().trim().min(1).max(1600), cart: cart.optional(),
  conversationId: uuid.optional(), newSession: z.boolean().optional() });
export const customerDraftSubmit = z.strictObject({ version: z.number().int().min(1) });
export const approvalVersion = z.strictObject({ expected_order_version: z.number().int().min(1) });
export const draftApproval = approvalVersion.extend({ approval_nonce: z.string().regex(/^[\w-]{43}$/) });
export const mockOutcome = z.strictObject({ outcome: z.enum(["PAID", "FAILED"]) });
export const productInput = z.object({
  sku: z.string().trim().min(2).max(18).regex(/^[A-Z0-9-]+$/),
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(240),
  category: z.enum(CATEGORIES),
  price: amount,
  active: z.boolean(),
  image: z.string().max(300).refine(v => !v || /^\/drinks\/[a-z0-9-]+\.webp$/.test(v) || /^https:\/\/[^\s]+$/.test(v)),
  flavor: z.string().trim().max(240).optional(),
  ingredients: z.string().trim().max(400).optional(),
  nutrition: z.strictObject({
    source: z.enum(["recipe", "demo"]),
    iceUnchanged: z.boolean(),
    profiles: z.array(z.strictObject({ size: key.optional(), sugar: key.optional(), kcal })).min(1).max(36),
  }).nullable().optional(),
  recipe: z.strictObject({
    lines: z.array(z.strictObject({ ingredient: key, grams: z.record(z.string().regex(/^([a-z0-9-]{1,24}|_)$/), portion), sugarScaled: z.boolean().optional() })).min(1).max(20),
    iceUnchanged: z.boolean().optional(),
  }).nullable().optional(),
  includedToppings: z.array(z.string().trim().min(1).max(40)).max(6).optional(),
  maxToppings: z.number().int().min(0).max(MAX_TOPPINGS).optional(),
  toppings: z.array(z.strictObject({ code: key, label: z.string().trim().min(1).max(40), extra: amount, available: z.boolean(), kcal: kcal.optional(), ingredient: key.optional(), grams: portion.optional() })).max(12).optional(),
  groups: z.array(z.object({
    code: group,
    defaultChoice: key.optional(),
    choices: z.array(z.object({ code: key, label: z.string().trim().min(1).max(32), extra: amount })).min(1).max(6),
  })).max(3),
}).superRefine((product, context) => {
  if (new Set(product.groups.map(group => group.code)).size !== product.groups.length ||
  product.groups.some(group => new Set(group.choices.map(choice => choice.code)).size !== group.choices.length)) {
    context.addIssue({ code: "custom", message: "Mã nhóm hoặc tùy chọn đang bị trùng." });
  }
  if (product.groups.some(group => group.defaultChoice && !group.choices.some(choice => choice.code === group.defaultChoice))) {
    context.addIssue({ code: "custom", message: "Mặc định phải là một lựa chọn của nhóm." });
  }
  if (product.toppings && new Set(product.toppings.map(topping => topping.code)).size !== product.toppings.length) {
    context.addIssue({ code: "custom", message: "Mã topping đang bị trùng." });
  }
  if (product.toppings?.some(topping => topping.ingredient !== undefined && topping.grams === undefined)) {
    context.addIssue({ code: "custom", message: "Topping gắn nguyên liệu cần nhập số gram mỗi phần." });
  }
  if (product.recipe) {
    const sizes = product.groups.find(group => group.code === "size")?.choices.map(choice => choice.code) ?? ["_"];
    const ingredientCodes = product.recipe.lines.map(line => line.ingredient);
    if (new Set(ingredientCodes).size !== ingredientCodes.length) {
      context.addIssue({ code: "custom", message: "Mỗi nguyên liệu chỉ nên xuất hiện một lần trong công thức." });
    }
    if (product.recipe.lines.some(line => Object.keys(line.grams).length !== sizes.length || sizes.some(size => line.grams[size] === undefined))) {
      context.addIssue({ code: "custom", message: "Mỗi nguyên liệu cần số gram cho đúng các size của món." });
    }
  }
  const profiles = product.nutrition?.profiles;
  if (profiles) {
    const valid = (groupCode: "size" | "sugar", code?: string) => {
      const selection = product.groups.find(group => group.code === groupCode);
      return selection ? selection.choices.some(choice => choice.code === code) : code === undefined;
    };
    if (profiles.some(profile => !valid("size", profile.size) || !valid("sugar", profile.sugar)) ||
        new Set(profiles.map(profile => JSON.stringify([profile.size, profile.sugar]))).size !== profiles.length) {
      context.addIssue({ code: "custom", message: "Mỗi giá trị calo phải ứng với một cấu hình size và đường hợp lệ, không trùng cấu hình." });
    }
  }
});
export const adjustment = z.object({
  delta: z.number().int().min(-10000).max(10000).refine(n => n !== 0),
  reason: z.string().trim().min(2).max(200),
  requestKey: uuid,
});
export const settings = z.object({
  name: z.string().trim().min(2).max(60), address: z.string().trim().min(2).max(200),
  hours: z.string().trim().min(2).max(60), accepting: z.boolean(),
  deliveryPolicy: z.string().trim().min(1).max(2000).nullable().optional(),
  returnsPolicy: z.string().trim().min(1).max(2000).nullable().optional(),
  autoConfirmMax: z.number().int().min(1000).max(5000000).nullable().optional(),
});
export const faqTopic = z.enum(["PICKUP", "HOURS", "DELIVERY", "RETURNS", "PAYMENT"]);
export const day = z.iso.date();
export const orderStatus = z.custom<keyof typeof STATUSES>(v => typeof v === "string" && Object.hasOwn(STATUSES, v));
