import { describe, expect, it } from "vitest";
import type { CartItem, Product } from "../../src/lib/domain";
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

describe("quote pricing", () => {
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
