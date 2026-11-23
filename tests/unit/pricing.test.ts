import { describe, expect, it } from "vitest";
import { cartKey, type CartItem, type Product } from "../../src/lib/domain";
import { priceCart, type Promotion } from "../../src/server/pricing";

const now = new Date("2026-11-21T10:00:00Z");
const demo: Promotion = {
  code: "DEMO10", type: "FIXED", value: 10000, minSpend: 100000, isActive: true,
  startAt: new Date("2026-11-20"), endAt: new Date("2026-11-30"),
};
const milkTea: Product = {
  id: "tea", sku: "TS01", name: "Trà sữa trân châu", description: "", image: "", category: "Trà sữa",
  price: 35000, stock: 30, active: true, groups: [
    { code: "size", choices: [{ code: "m", label: "Size M", extra: 0 }, { code: "l", label: "Size L", extra: 5000 }] },
    { code: "sugar", choices: [{ code: "normal", label: "Ngọt bình thường", extra: 0 }, { code: "less", label: "Ít ngọt", extra: 0 }] },
  ],
};
const cake: Product = { ...milkTea, id: "cake", sku: "BK01", name: "Bánh tiramisu", category: "Bánh ngọt", price: 45000, groups: [] };
const items: CartItem[] = [{ productId: milkTea.id, quantity: 2, options: { sugar: "less" } }, { productId: cake.id, quantity: 1, options: {} }];
const menu = [milkTea, cake];
const teaWithToppings: Product = { ...milkTea, maxToppings: 2, includedToppings: ["Trân châu đen"], toppings: [
  { code: "pudding", label: "Pudding", extra: 7000, available: true },
  { code: "thach-dua", label: "Thạch dừa", extra: 5000, available: false },
] };

describe("quote pricing", () => {
  it("prices toppings per cup and keeps different configurations as separate lines", () => {
    const small: CartItem = { productId: milkTea.id, quantity: 1, options: { size: "m", sugar: "less" } };
    const large: CartItem = { ...small, quantity: 2, options: { size: "l" }, toppings: ["pudding"] };
    const quote = priceCart([small, large], [teaWithToppings], true);
    expect(quote.total).toBe(129000);
    expect(quote.items[0].toppingDetails).toBeUndefined();
    expect(quote.items[1]).toMatchObject({ unitPrice: 47000, total: 94000, toppings: ["pudding"],
      toppingDetails: [{ label: "Pudding", extra: 7000 }] });
    const reordered = [small, large].map(({ options, quantity, productId, toppings }) => ({ options, quantity, productId, toppings }));
    expect(priceCart(reordered, [teaWithToppings], true).quote).toBe(quote.quote);
    expect(cartKey({ ...small, toppings: ["pudding"] })).not.toBe(cartKey(small));
    expect(cartKey({ ...small, toppings: ["pudding", "thach-dua"] })).toBe(cartKey({ ...small, toppings: ["thach-dua", "pudding"] }));
  });

  it("validates sold-out, incompatible and excess toppings", () => {
    const base = items[0];
    expect(() => priceCart([{ ...base, toppings: ["thach-dua"] }], [teaWithToppings], true)).toThrow("đang hết");
    expect(() => priceCart([{ ...base, toppings: ["syrup"] }], [teaWithToppings], true)).toThrow("không dùng được");
    expect(() => priceCart([{ ...base, toppings: ["pudding", "pudding"] }], [teaWithToppings], true)).toThrow("mỗi loại một phần");
  });

  it("uses the configured default even when it is not first in the list", () => {
    const [size, ...groups] = milkTea.groups;
    const configured = { ...milkTea, groups: [{ ...size, defaultChoice: "l" }, ...groups] };
    expect(priceCart([{ ...items[0], quantity: 1 }], [configured], true).items[0]).toMatchObject({ options: { size: "l" }, total: 40000 });
  });

  it("applies the demo discount once and charges nothing for less sugar", () => {
    const quote = priceCart(items, menu, true, { code: demo.code, promotion: demo }, now);
    expect(quote).toMatchObject({ subtotal: 115000, discount: 10000, total: 105000, promotionCode: demo.code, warnings: [] });
    expect(quote.items[0]).toMatchObject({ unitPrice: 35000, labels: ["Size M", "Ít ngọt"] });
  });

  it("adds the large size supplement per item", () => {
    const quote = priceCart([{ ...items[0], options: { size: "l", sugar: "less" } }], menu, true);
    expect(quote).toMatchObject({ subtotal: 80000, discount: 0, total: 80000 });
  });

  it("applies the discount at exactly the minimum order value", () => {
    const quote = priceCart(items, [{ ...milkTea, price: 27500 }, cake], true, { code: demo.code, promotion: demo }, now);
    expect(quote).toMatchObject({ subtotal: 100000, discount: 10000, total: 90000 });
  });

  it.each([
    ["below minimum", [items[0]], { code: demo.code, promotion: demo }],
    ["expired", items, { code: demo.code, promotion: { ...demo, endAt: now } }],
    ["unknown", items, { code: "INVALID" }],
  ] as const)("returns a warning for %s offers", (_case, cart, offer) => {
    const quote = priceCart([...cart], menu, true, offer, now);
    expect(quote.discount).toBe(0);
    expect(quote.promotionCode).toBeNull();
    expect(quote.warnings).toHaveLength(1);
  });
});
