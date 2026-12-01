import { defaultChoice, type CartItem, type Ingredient, type NutritionProfile, type NutritionSource, type Options, type Product, type ProductRecipe } from "./domain";

export type NutritionEstimate = { kcal: number; source: NutritionSource };

export const SINGLE_SIZE = "_";
// Share of a sugarScaled ingredient used at each sugar level; an unknown level gives no estimate.
export const SUGAR_FACTOR: Record<string, number> = { normal: 1, less: 0.5, none: 0 };
export type IngredientMap = ReadonlyMap<string, Ingredient>;
export type BreakdownLine = { ingredient: string; name: string; grams: number; kcal: number };

const portionKcal = (grams: number, ingredient: Ingredient) => Math.round(grams * ingredient.kcalPer100 / 100);

// One portion of a recipe. A missing ingredient, size amount or sugar level returns undefined, so a gap never becomes a wrong number.
export function recipeLines(recipe: ProductRecipe, ingredients: IngredientMap, size?: string, sugar?: string): BreakdownLine[] | undefined {
  const lines: BreakdownLine[] = [];
  for (const line of recipe.lines) {
    const ingredient = ingredients.get(line.ingredient);
    const amount = line.grams[size ?? SINGLE_SIZE];
    const factor = line.sugarScaled && sugar !== undefined ? SUGAR_FACTOR[sugar] : 1;
    if (!ingredient || amount === undefined || factor === undefined) return;
    const grams = amount * factor;
    lines.push({ ingredient: ingredient.code, name: ingredient.name, grams, kcal: portionKcal(grams, ingredient) });
  }
  return lines;
}

// Recomputes recipe-based kcal on every menu read, so a new product or an edited ingredient never leaves stale numbers.
export function withDerivedNutrition(product: Product, ingredients: IngredientMap): Product {
  const toppings = product.toppings?.map(topping => {
    if (!topping.ingredient) return topping;
    const ingredient = ingredients.get(topping.ingredient);
    return { ...topping, kcal: ingredient && topping.grams !== undefined ? portionKcal(topping.grams, ingredient) : undefined };
  });
  const { recipe } = product;
  if (!recipe?.lines.length) return { ...product, toppings };
  const profiles: NutritionProfile[] = [];
  let demo = false;
  for (const size of product.groups.find(group => group.code === "size")?.choices ?? [undefined]) {
    for (const sugar of product.groups.find(group => group.code === "sugar")?.choices ?? [undefined]) {
      const lines = recipeLines(recipe, ingredients, size?.code, sugar?.code);
      if (!lines) continue;
      profiles.push({ size: size?.code, sugar: sugar?.code, kcal: lines.reduce((sum, line) => sum + line.kcal, 0) });
      demo ||= lines.some(line => ingredients.get(line.ingredient)?.source === "demo");
    }
  }
  const nutrition = profiles.length ? { source: demo ? "demo" as const : "recipe" as const, iceUnchanged: recipe.iceUnchanged ?? false, profiles } : null;
  return { ...product, toppings, nutrition };
}

// Ingredient-level view of one configuration for the agent; lines is undefined for products without a complete recipe.
export function nutritionBreakdown(product: Product, ingredients: IngredientMap, options: Options = {}, toppingCodes: readonly string[] = []) {
  const pick = (code: "size" | "sugar") => {
    const group = product.groups.find(row => row.code === code);
    return group && (options[code] ?? defaultChoice(group).code);
  };
  return {
    estimate: estimateNutrition(product, options, toppingCodes),
    lines: product.recipe?.lines.length ? recipeLines(product.recipe, ingredients, pick("size"), pick("sugar")) : undefined,
    toppings: toppingCodes.flatMap(code => {
      const topping = product.toppings?.find(row => row.code === code);
      return topping?.kcal === undefined ? [] : [{ label: topping.label, kcal: topping.kcal }];
    }),
  };
}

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
  return `${estimate.kcal} kcal ước tính`;
}
