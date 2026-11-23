import { defaultChoice, MAX_TOPPINGS, type CartItem, type Options, type OrderLine, type Product, type ToppingPrice } from "../lib/domain";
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

export function configureProduct(product: Product, requested: Options) {
  if (Object.keys(requested).some(code => !product.groups.some(group => group.code === code))) return { error: "GROUP" } as const;
  const labels: string[] = [];
  const options: Options = {};
  let unitPrice = product.price;
  for (const group of product.groups) {
    const code = requested[group.code];
    const selected = code ? group.choices.find(choice => choice.code === code) : defaultChoice(group);
    if (!selected) return { error: "CHOICE" } as const;
    options[group.code] = selected.code;
    labels.push(selected.label);
    unitPrice += selected.extra;
  }
  return { options, labels, unitPrice };
}

export function configureToppings(product: Pick<Product, "toppings" | "maxToppings">, requested: readonly string[] = []) {
  if (requested.length > (product.maxToppings ?? MAX_TOPPINGS) || new Set(requested).size !== requested.length) {
    return { error: "LIMIT" } as const;
  }
  const toppingDetails: ToppingPrice[] = [];
  for (const code of [...requested].sort()) {
    const topping = product.toppings?.find(choice => choice.code === code);
    if (!topping) return { error: "CHOICE" } as const;
    if (!topping.available) return { error: "UNAVAILABLE", label: topping.label } as const;
    toppingDetails.push({ code: topping.code, label: topping.label, extra: topping.extra });
  }
  return { toppingDetails, extra: toppingDetails.reduce((total, topping) => total + topping.extra, 0) };
}

export function priceCart(items: CartItem[], menu: Product[], accepting: boolean, offer?: { code: string; promotion?: Promotion }, now = new Date()) {
  const counts = quantities(items);
  const productsById = new Map(menu.map(product => [product.id, product]));
  const lines = items.map(({ productId, quantity, options: requestedOptions, toppings }): OrderLine => {
    const product = productsById.get(productId);
    if (!product?.active) throw new AppError(422, "Có món đã ngừng bán. Vui lòng kiểm tra giỏ.", { productId });
    if (product.stock < (counts.get(product.id) ?? 0)) {
      throw new AppError(422, `${product.name} chỉ còn ${product.stock} phần.`, { productId: product.id, reason: "STOCK" });
    }
    const configuration = configureProduct(product, requestedOptions);
    if (configuration.error === "GROUP") {
      throw new AppError(422, `Tùy chọn của ${product.name} đã thay đổi. Vui lòng chọn lại món.`, { productId: product.id });
    }
    if (configuration.error === "CHOICE") {
      throw new AppError(422, `Tùy chọn của ${product.name} không còn hợp lệ.`, { productId: product.id });
    }
    const additions = configureToppings(product, toppings);
    if (additions.error) {
      const message = additions.error === "UNAVAILABLE" ? `Topping ${additions.label} của ${product.name} đang hết.`
        : additions.error === "LIMIT" ? `${product.name} cho thêm tối đa ${product.maxToppings ?? MAX_TOPPINGS} loại topping, mỗi loại một phần trên mỗi ly.`
          : `Có topping không dùng được với ${product.name}. Vui lòng chọn lại.`;
      throw new AppError(422, message, { productId: product.id, reason: "TOPPING" });
    }
    const { options, labels } = configuration;
    const { toppingDetails, extra } = additions;
    const unitPrice = configuration.unitPrice + extra;
    return { productId, quantity, options, labels: [...labels, ...toppingDetails.map(topping => `Thêm ${topping.label}`)],
      ...(toppingDetails.length ? { toppings: toppingDetails.map(topping => topping.code), toppingDetails } : {}),
      name: product.name, unitPrice, total: unitPrice * quantity };
  });
  const subtotal = lines.reduce((sum, item) => sum + item.total, 0);
  if (subtotal > 100000000) throw new AppError(422, "Vui lòng chia giỏ thành các đơn nhỏ hơn.");
  const discount = offer?.promotion ? promotionAmount(offer.promotion, subtotal, now) : 0;
  const warnings = offer && !discount ? [`Mã ${offer.code} không hợp lệ hoặc chưa đủ điều kiện áp dụng.`] : [];
  const promotionCode = discount ? offer!.code : null;
  const quote = tokenHash(JSON.stringify(offer ? [lines, offer.code, discount] : lines));
  return { items: lines, subtotal, discount, total: subtotal - discount, accepting, promotionCode, warnings, quote };
}
