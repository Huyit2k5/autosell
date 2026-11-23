import { defaultChoice, type CartItem, type NutritionSource, type Options, type Product } from "./domain";

export type NutritionEstimate = { kcal: number; source: NutritionSource };

export function estimateNutrition(product: Product, options: Options = {}, toppings: readonly string[] = []): NutritionEstimate | undefined {
  if (!product.nutrition || Object.keys(options).some(code => !product.groups.some(group => group.code === code))) return;
  const selected: Options = {};
  for (const group of product.groups) {
    const requested = options[group.code];
    const initial = defaultChoice(group);
    const choice = requested === undefined ? initial : group.choices.find(value => value.code === requested);
    if (!choice || (group.code === "ice" && !product.nutrition.iceUnchanged && choice.code !== initial.code)) return;
    selected[group.code] = choice.code;
  }

  const profile = product.nutrition.profiles.find(row => row.size === selected.size && row.sugar === selected.sugar);
  if (!profile) return;
  let kcal = profile.kcal;
  for (const code of toppings) {
    const topping = product.toppings?.find(choice => choice.code === code && choice.available);
    if (topping?.kcal === undefined) return;
    kcal += topping.kcal;
  }
  return { kcal, source: product.nutrition.source };
}

export function estimateCartNutrition(items: readonly CartItem[], menu: readonly Product[]) {
  const products = new Map(menu.map(product => [product.id, product]));
  const lines = items.map(item => {
    const product = products.get(item.productId);
    return product && estimateNutrition(product, item.options, item.toppings);
  });
  const total = lines.every(line => line !== undefined)
    ? { kcal: lines.reduce((sum, line, index) => sum + line!.kcal * items[index].quantity, 0),
        source: lines.some(line => line!.source === "demo") ? "demo" as const : "recipe" as const }
    : undefined;
  return { lines, total };
}

export function nutritionLabel(estimate: NutritionEstimate) {
  return `${estimate.kcal} kcal ước tính${estimate.source === "demo" ? " · dữ liệu demo" : ""}`;
}
