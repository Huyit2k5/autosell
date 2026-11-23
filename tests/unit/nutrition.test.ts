import { describe, expect, it } from "vitest";
import { estimateCartNutrition, estimateNutrition } from "../../src/lib/nutrition";
import type { Product } from "../../src/lib/domain";

const tea: Product = {
  id: "tea", sku: "TC01", name: "Trà đào", category: "Trà trái cây", description: "", image: "", price: 32000, stock: 7, active: true,
  groups: [
    { code: "size", choices: [{ code: "m", label: "Size M", extra: 0 }, { code: "l", label: "Size L", extra: 5000 }] },
    { code: "sugar", choices: [{ code: "normal", label: "Ngọt bình thường", extra: 0 }, { code: "less", label: "Ít ngọt", extra: 0 }] },
    { code: "ice", choices: [{ code: "normal", label: "Đá bình thường", extra: 0 }, { code: "none", label: "Không đá", extra: 0 }] },
  ],
  toppings: [{ code: "thach-dua", label: "Thạch dừa", extra: 5000, kcal: 30, available: true },
    { code: "pudding", label: "Pudding", extra: 7000, available: true }],
  nutrition: { source: "demo", iceUnchanged: false, profiles: [
    { size: "m", sugar: "normal", kcal: 135 }, { size: "m", sugar: "less", kcal: 115 }, { size: "l", sugar: "less", kcal: 145 },
  ] },
};

describe("menu nutrition", () => {
  it("uses defaults and adds only extra topping calories for the selected size and sugar level", () => {
    expect(estimateNutrition(tea)).toEqual({ kcal: 135, source: "demo" });
    expect(estimateNutrition(tea, { sugar: "less" }, ["thach-dua"])).toEqual({ kcal: 145, source: "demo" });
    expect(estimateNutrition(tea, { size: "l", sugar: "less" }, ["thach-dua"])).toEqual({ kcal: 175, source: "demo" });
  });

  it("does not estimate missing profiles, unverified ice changes or unknown topping calories", () => {
    expect(estimateNutrition(tea, { size: "l" })).toBeUndefined();
    expect(estimateNutrition(tea, { ice: "none" })).toBeUndefined();
    expect(estimateNutrition(tea, {}, ["pudding"])).toBeUndefined();
    expect(estimateNutrition(tea, {}, ["duong-den"])).toBeUndefined();
  });

  it("reports totals only when all lines are known and retains the demo label", () => {
    const cake: Product = { ...tea, id: "cake", groups: [], nutrition: { source: "recipe", iceUnchanged: false, profiles: [{ kcal: 135 }] } };
    const items = [{ productId: tea.id, quantity: 2, options: { sugar: "less" }, toppings: ["thach-dua"] },
      { productId: cake.id, quantity: 1, options: {} }];
    expect(estimateCartNutrition(items, [tea, cake])).toEqual({
      lines: [{ kcal: 145, source: "demo" }, { kcal: 135, source: "recipe" }], total: { kcal: 425, source: "demo" },
    });
    expect(estimateCartNutrition(items, [tea]).total).toBeUndefined();
  });
});
