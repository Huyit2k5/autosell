export const STORE_SLUG = "quan-ha";
export const STORE_NAME = "TwoChickens";
export const SHOP_PATH = `/shop/${STORE_SLUG}`;
export const CATEGORIES = ["Trà sữa", "Trà trái cây", "Cà phê", "Matcha", "Nước ép", "Bánh ngọt"] as const;
export const GROUP_LABELS = { size: "Size", sugar: "Mức đường", ice: "Mức đá" } as const;
export type OptionGroup = keyof typeof GROUP_LABELS;
export type Options = Partial<Record<OptionGroup, string>>;
export const MAX_TOPPINGS = 3;
export interface ToppingPrice {
  code: string;
  label: string;
  extra: number;
}
export interface Topping extends ToppingPrice {
  available: boolean;
  // With ingredient and grams set, the menu derives kcal from the ingredient list, so kcal is only typed by hand without them.
  kcal?: number;
  ingredient?: string;
  grams?: number;
}
export type NutritionSource = "recipe" | "demo";
export type Ingredient = { code: string; name: string; kcalPer100: number; source: NutritionSource };
// grams is per portion, keyed by size code ("_" when the product has no size group). sugarScaled lines follow the sugar level.
export type RecipeLine = { ingredient: string; grams: Record<string, number>; sugarScaled?: boolean };
export type ProductRecipe = { lines: RecipeLine[]; iceUnchanged?: boolean };
export type NutritionProfile = { size?: string; sugar?: string; kcal: number };
export type ProductNutrition = { source: NutritionSource; iceUnchanged: boolean; profiles: NutritionProfile[] };
export type Role = "OWNER" | "STAFF";
export type OrderSource = "MENU" | "CUSTOMER_CHAT" | "SELLER_CHAT";

export const STATUSES = {
  CUSTOMER_DRAFT: { label: "Đơn nháp", color: "amber" },
  PENDING_CONFIRMATION: { label: "Chờ quán xác nhận", color: "amber" },
  CONFIRMED: { label: "Quán đã xác nhận", color: "blue" },
  PAYMENT_PENDING: { label: "Mời bạn thanh toán", color: "blue" },
  PAYMENT_FAILED: { label: "Thanh toán chưa thành công", color: "red" },
  PAID: { label: "Đã nhận thanh toán", color: "teal" },
  PREPARING: { label: "Đang pha chế", color: "teal" },
  READY: { label: "Có thể đến lấy", color: "purple" },
  COMPLETED: { label: "Đã giao · Đã thanh toán", color: "teal" },
  CANCELLED: { label: "Đơn đã hủy", color: "red" },
} as const;
export type OrderStatus = keyof typeof STATUSES;
export const ORDER_STEPS = ["PENDING_CONFIRMATION", "CONFIRMED", "PREPARING", "READY", "COMPLETED"] as const;
export const CHAT_ORDER_STEPS = ["PENDING_CONFIRMATION", "CONFIRMED", "PAYMENT_PENDING", "PAID", "PREPARING", "READY", "COMPLETED"] as const;

export interface Product {
  id: string;
  sku: string;
  name: string;
  description: string;
  category: string;
  image: string;
  price: number;
  stock: number;
  active: boolean;
  groups: { code: OptionGroup; defaultChoice?: string; choices: { code: string; label: string; extra: number }[] }[];
  toppings?: Topping[];
  maxToppings?: number;
  includedToppings?: string[];
  flavor?: string;
  ingredients?: string;
  nutrition?: ProductNutrition | null;
  recipe?: ProductRecipe | null;
}
export interface Store {
  slug: string;
  name: string;
  address: string;
  hours: string;
  accepting: boolean;
}
export type StoreSettingsData = Store & { deliveryPolicy: string | null; returnsPolicy: string | null; autoConfirmMax: number | null };
export interface CartItem {
  productId: string;
  quantity: number;
  options: Options;
  toppings?: string[];
}
export interface OrderLine extends CartItem {
  name: string;
  unitPrice: number;
  labels: string[];
  toppingDetails?: ToppingPrice[];
  total: number;
}
export interface Order {
  id: string;
  code: string;
  customerName: string;
  note: string;
  status: OrderStatus;
  source: OrderSource;
  subtotal: number;
  discount: number;
  promotionCode: string | null;
  paymentId?: string;
  total: number;
  version: number;
  reason: string | null;
  createdAt: string;
  items: OrderLine[];
  history?: { status: OrderStatus; time: string }[];
}
export interface Seller { id: string; name: string; role: Role }

const moneyFormatter = new Intl.NumberFormat("vi-VN");
const timeFormatter = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit",
});
const dateFormatter = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Ho_Chi_Minh", dateStyle: "short" });
export const money = (value: number) => `${moneyFormatter.format(value)} ₫`;
export const time = (value: string) => timeFormatter.format(new Date(value));
export const localDate = () => dateFormatter.format(new Date());
export const defaultChoice = (group: Product["groups"][number]) =>
  group.choices.find(choice => choice.code === group.defaultChoice) ?? group.choices[0];
export const cartKey = (item: CartItem) =>
  JSON.stringify([item.productId, item.options.size, item.options.sugar, item.options.ice, [...(item.toppings ?? [])].sort()]);
export function cartItemFromOrder({ productId, quantity, options, toppingDetails }: Pick<OrderLine, "productId" | "quantity" | "options" | "toppingDetails">): CartItem {
  return { productId, quantity, options, ...(toppingDetails?.length ? { toppings: toppingDetails.map(topping => topping.code) } : {}) };
}
export const normalize = (value: string) =>
  value.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "").replaceAll("đ", "d");
