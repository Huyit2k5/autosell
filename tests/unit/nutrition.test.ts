import { describe, expect, it } from "vitest";
import { estimateCartNutrition, estimateNutrition, nutritionBreakdown, withDerivedNutrition } from "../../src/lib/nutrition";
import type { Ingredient, Product } from "../../src/lib/domain";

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

describe("recipe nutrition", () => {
  const ingredients = new Map<string, Ingredient>([
    ["syrup-duong", { code: "syrup-duong", name: "Syrup đường", kcalPer100: 200, source: "recipe" }],
    ["syrup-dao", { code: "syrup-dao", name: "Syrup đào", kcalPer100: 250, source: "recipe" }],
    ["thach-dua", { code: "thach-dua", name: "Thạch dừa", kcalPer100: 150, source: "recipe" }],
  ]);
  const peach: Product = { ...tea, nutrition: null, toppings: [{ code: "thach-dua", label: "Thạch dừa", extra: 5000, available: true, ingredient: "thach-dua", grams: 20 }],
    recipe: { iceUnchanged: true, lines: [
      { ingredient: "syrup-dao", grams: { m: 30, l: 40 } },
      { ingredient: "syrup-duong", grams: { m: 20, l: 25 }, sugarScaled: true },
    ] } };

  it("derives every size and sugar level plus topping kcal, so a new product needs no typed numbers", () => {
    const menu = withDerivedNutrition(peach, ingredients);
    expect(menu.nutrition).toMatchObject({ source: "recipe", iceUnchanged: true });
    expect(estimateNutrition(menu)).toEqual({ kcal: 115, source: "recipe" });
    expect(estimateNutrition(menu, { size: "l", sugar: "less" }, ["thach-dua"])).toEqual({ kcal: 100 + 25 + 30, source: "recipe" });
  });

  it("follows an edited ingredient and labels demo data", () => {
    const edited = new Map(ingredients).set("syrup-dao", { ...ingredients.get("syrup-dao")!, kcalPer100: 300, source: "demo" });
    expect(estimateNutrition(withDerivedNutrition(peach, edited), { sugar: "less" })).toEqual({ kcal: 110, source: "demo" });
  });

  it("gives no number when an ingredient, size amount or sugar level is unknown", () => {
    const missing = new Map(ingredients);
    missing.delete("syrup-duong");
    expect(withDerivedNutrition(peach, missing).nutrition).toBeNull();
    expect(withDerivedNutrition({ ...peach, recipe: { lines: [{ ingredient: "syrup-dao", grams: { m: 30 } }] } }, ingredients).nutrition?.profiles)
      .toEqual([{ size: "m", sugar: "normal", kcal: 75 }, { size: "m", sugar: "less", kcal: 75 }]);
    const odd = { ...peach, groups: tea.groups.map(group => group.code === "sugar" ? { ...group, choices: [{ code: "extra", label: "Thêm đường", extra: 0 }] } : group) };
    expect(withDerivedNutrition(odd, ingredients).nutrition).toBeNull();
  });

  it("breaks one configuration down into lines that add up to its kcal", () => {
    const menu = withDerivedNutrition(peach, ingredients);
    const { estimate, lines, toppings } = nutritionBreakdown(menu, ingredients, { size: "m", sugar: "less" }, ["thach-dua"]);
    expect(lines).toEqual([{ ingredient: "syrup-dao", name: "Syrup đào", grams: 30, kcal: 75 }, { ingredient: "syrup-duong", name: "Syrup đường", grams: 10, kcal: 20 }]);
    expect(lines!.reduce((sum, line) => sum + line.kcal, 0) + toppings.reduce((sum, row) => sum + row.kcal, 0)).toBe(estimate!.kcal);
  });
});
