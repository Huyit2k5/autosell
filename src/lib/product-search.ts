import { normalize, type Product } from "./domain";

type SearchableProduct = Pick<Product, "sku" | "name" | "category" | "active">;
const words = (value: string): string[] => normalize(value).match(/[a-z0-9]+/g) ?? [];
const queryAliases: Record<string, string[]> = { cf: ["ca", "phe"], cafe: ["ca", "phe"] };

function distance(left: string, right: string) {
  let previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let i = 1; i <= left.length; i++) {
    const current = [i];
    for (let j = 1; j <= right.length; j++) {
      current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + Number(left[i - 1] !== right[j - 1]));
    }
    previous = current;
  }
  return previous[right.length];
}

function rank(query: string[], product: SearchableProduct) {
  const name = words(product.name);
  const phrase = query.join(" ");
  if (phrase === words(product.sku).join(" ")) return 120;
  if (phrase === name.join(" ")) return 110;
  if (name.join("").includes(query.join(""))) return 95;
  if (phrase === words(product.category).join(" ")) return 80;

  let position = 0;
  let penalty = 0;
  for (const token of query) {
    const exact = name.indexOf(token, position);
    if (exact >= 0) { position = exact + 1; continue; }
    const abbreviation = token.length >= 2 && token.length <= 4
      ? name.findIndex((_, index) => index >= position && name.slice(index, index + token.length).map(word => word[0]).join("") === token)
      : -1;
    if (abbreviation >= 0) { position = abbreviation + token.length; penalty += 2; continue; }
    const similar = name.findIndex((word, index) => index >= position && (token.length >= 3 && word.startsWith(token) ||
      token.length >= 4 && Math.abs(word.length - token.length) <= 1 && distance(token, word) <= 1));
    if (similar < 0) return 0;
    position = similar + 1;
    penalty += 4;
  }
  return Math.max(1, 75 - penalty);
}

export function searchProducts<T extends SearchableProduct>(products: readonly T[], input: string, limit = 10) {
  const query = words(input.slice(0, 100)).flatMap(word => Object.hasOwn(queryAliases, word) ? queryAliases[word] : [word]);
  const ranked = products.filter(product => product.active).map(product => ({ product, score: query.length ? rank(query, product) : 1 }))
    .filter(candidate => candidate.score > 0)
    .sort((a, b) => b.score - a.score || a.product.sku.localeCompare(b.product.sku));
  return { products: ranked.slice(0, limit).map(candidate => candidate.product), ambiguous: Boolean(query.length && ranked[1] && ranked[0].score === ranked[1].score) };
}
