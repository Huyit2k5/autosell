import { expect, it } from "vitest";
import { searchProducts } from "../../src/lib/product-search";

const products = [
  { sku: "TS01", name: "Trà sữa trân châu", category: "Trà sữa", active: true },
  { sku: "TS02", name: "Trà sữa ô long", category: "Trà sữa", active: true },
  { sku: "TC01", name: "Trà đào", category: "Trà trái cây", active: true },
  { sku: "TC02", name: "Trà vải", category: "Trà trái cây", active: true },
  { sku: "CF01", name: "Cà phê sữa", category: "Cà phê", active: true },
  { sku: "BK01", name: "Bánh tiramisu", category: "Bánh ngọt", active: true },
  { sku: "BK02", name: "Bánh flan", category: "Bánh ngọt", active: true },
];

it.each([
  ["Trà sữa trân châu", "TS01"], ["TRA SUA TRAN CHAU", "TS01"], ["ts tran chau", "TS01"],
  ["tstc", "TS01"], ["ts02", "TS02"], ["tra dao", "TC01"], ["trà vải", "TC02"],
  ["cf sua", "CF01"], ["TIRA MISU", "BK01"], ["bánh flann", "BK02"],
])("finds %s", (text, sku) => {
  expect(searchProducts(products, text).products[0]?.sku).toBe(sku);
});

it("keeps equally ranked candidates when the name is ambiguous", () => {
  const sameName = { ...products[0], sku: "TS03" };
  expect(searchProducts(products, "tra sua")).toMatchObject({ ambiguous: true, products: [products[0], products[1]] });
  expect(searchProducts([...products, sameName], "trà sữa trân châu")).toMatchObject({ ambiguous: true, products: [products[0], sameName] });
});

it("filters unavailable catalog entries and does not return unrelated names", () => {
  expect(searchProducts([{ ...products[0], active: false }], "ts01").products).toEqual([]);
  expect(searchProducts(products, "tra dao").products).toEqual([products[2]]);
  expect(searchProducts(products, "banh mi").products).toEqual([]);
});
