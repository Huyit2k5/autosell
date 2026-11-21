import type { CartItem, OrderLine, Product } from "../lib/domain";
import { tokenHash } from "./auth";
import { AppError } from "./errors";

export type Promotion = {
  code: string;
  type: "FIXED" | "PERCENT";
  value: number;
  minSpend: number;
  startAt: Date;
  endAt: Date;
  isActive: boolean;
};

export function quantities(items: CartItem[]) {
  const result = new Map<string, number>();
  for (const row of items) result.set(row.productId, (result.get(row.productId) ?? 0) + row.quantity);
  return result;
}

export function promotionAmount(promotion: Promotion, subtotal: number, now = new Date()) {
  if (!promotion.isActive || now < promotion.startAt || now >= promotion.endAt || subtotal < promotion.minSpend) return 0;
  const reduction = promotion.type === "FIXED" ? promotion.value : Math.floor(subtotal * promotion.value / 100);
  return Math.min(subtotal, reduction);
}

export function priceCart(items: CartItem[], menu: Product[], accepting: boolean, offer?: { code: string; promotion?: Promotion }, now = new Date()) {
  const counts = quantities(items);
  const productsById = new Map(menu.map(product => [product.id, product]));
  const lines = items.map((item): OrderLine => {
    const product = productsById.get(item.productId);
    if (!product?.active) throw new AppError(422, "Có món đã ngừng bán. Vui lòng kiểm tra giỏ.", { productId: item.productId });
    if (product.stock < (counts.get(product.id) ?? 0)) {
      throw new AppError(422, `${product.name} chỉ còn ${product.stock} phần.`, { productId: product.id, reason: "STOCK" });
    }
    if (Object.keys(item.options).some(code => !product.groups.some(group => group.code === code))) {
      throw new AppError(422, `Tùy chọn của ${product.name} đã thay đổi. Vui lòng chọn lại món.`, { productId: product.id });
    }
    const labels: string[] = [];
    const options: CartItem["options"] = {};
    let unitPrice = product.price;
    for (const group of product.groups) {
      const id = item.options[group.code];
      const selected = id ? group.choices.find(choice => choice.code === id) : group.choices[0];
      if (!selected) throw new AppError(422, `Tùy chọn của ${product.name} không còn hợp lệ.`, { productId: product.id });
      options[group.code] = selected.code;
      labels.push(selected.label);
      unitPrice += selected.extra;
    }
    return { ...item, options, labels, name: product.name, unitPrice, total: unitPrice * item.quantity };
  });
  const subtotal = lines.reduce((sum, item) => sum + item.total, 0);
  if (subtotal > 100000000) throw new AppError(422, "Vui lòng chia giỏ thành các đơn nhỏ hơn.");
  const discount = offer?.promotion ? promotionAmount(offer.promotion, subtotal, now) : 0;
  const warnings = offer && !discount ? [`Mã ${offer.code} không hợp lệ, đã hết hạn hoặc đơn chưa đạt giá trị tối thiểu.`] : [];
  const promotionCode = discount ? offer!.code : null;
  const quote = tokenHash(JSON.stringify(offer ? [lines, offer.code, discount] : lines));
  return { items: lines, subtotal, discount, total: subtotal - discount, accepting, promotionCode, warnings, quote };
}
