import { eq } from "drizzle-orm";
import type { CartItem, Options, Product } from "../lib/domain";
import { catalog } from "./catalog";
import { db } from "./db";
import { configureProduct, configureToppings, priceCart } from "./pricing";
import { stores } from "./schema";

const suggestionsLimit = 3;
type Choice = { items: CartItem[]; total: number };
type ComboRequest = { budget: number; drinks: number; snacks: number; drinkOptions?: Options; drinkToppings?: string[] };

// Keep the three cheapest distinct carts for each quantity. Every new product
// can extend any of those carts with the same prices and stock constraints.
function cheapest(menu: Product[], quantity: number, budget: number, options: Options, toppings?: string[]) {
  let choices: Choice[][] = Array.from({ length: quantity + 1 }, () => []);
  choices[0] = [{ items: [], total: 0 }];
  for (const product of menu) {
    if (!quantity || !product.stock) continue;
    const configuration = configureProduct(product, options);
    if (configuration.error) continue;
    const additions = configureToppings(product, toppings);
    if (additions.error) continue;
    const next = choices.map(previous => [...previous]);
    for (const [count, combinations] of choices.entries()) {
      for (let added = 1; added <= Math.min(quantity - count, product.stock); added++) {
        for (const choice of combinations) {
          const total = choice.total + (configuration.unitPrice + additions.extra) * added;
          if (total > budget) break;
          const item = { productId: product.id, quantity: added, options: configuration.options,
            ...(toppings?.length ? { toppings } : {}) };
          next[count + added].push({ total, items: [...choice.items, item] });
        }
      }
    }
    choices = next.map(previous => previous.sort((a, b) => a.total - b.total).slice(0, suggestionsLimit));
  }
  return choices[quantity];
}

export async function recommendCombos(storeId: string, { budget, drinks, snacks, drinkOptions = {}, drinkToppings }: ComboRequest) {
  return db.transaction(async tx => {
    const [store] = await tx.select({ accepting: stores.accepting }).from(stores).where(eq(stores.id, storeId));
    const accepting = store?.accepting ?? false;
    const menu = await catalog(storeId, {}, tx);
    const beverages = cheapest(menu.filter(product => product.category !== "Bánh ngọt"), drinks, budget, drinkOptions, drinkToppings);
    const desserts = cheapest(menu.filter(product => product.category === "Bánh ngọt"), snacks, budget, {});
    const combos = beverages.flatMap(drink => desserts.map(snack => ({
      total: drink.total + snack.total, items: [...drink.items, ...snack.items],
    }))).filter(combo => combo.total <= budget).sort((a, b) => a.total - b.total).slice(0, suggestionsLimit)
      .map(({ items }) => {
        const quote = priceCart(items, menu, accepting);
        return { total: quote.total, items: quote.items };
      });
    return { budget, drinks, snacks, accepting, combos };
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
}
