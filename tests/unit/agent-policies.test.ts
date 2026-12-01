import { expect, it } from "vitest";
import { allowedTools } from "../../src/server/agent/policies";

it("lets the customer read the catalog and fill a cart but never write an order", () => {
  const customer = allowedTools({ kind: "CUSTOMER" });
  expect(customer).toEqual([
    "search_products", "get_product_options", "get_product_stock", "get_applicable_promotions",
    "calculate_cart", "get_store_faq", "recommend_combos", "get_order", "get_nutrition_breakdown", "set_cart", "remember_preference",
    "list_my_orders",
  ]);
  expect(customer).not.toContain("create_draft_order");
  expect(customer).not.toContain("update_draft_order");
  expect(allowedTools({ kind: "SELLER", role: "STAFF" })).not.toContain("set_cart");
});

it("preserves the owner-only report permission and never exposes payment mutations", () => {
  const owner = allowedTools({ kind: "SELLER", role: "OWNER" });
  expect(owner).toContain("get_sales_summary");
  const staff = allowedTools({ kind: "SELLER", role: "STAFF" });
  expect(staff).toContain("get_customer");
  expect(staff).not.toContain("get_sales_summary");
  expect(owner).not.toContain("confirm_order");
  expect(owner).not.toContain("mark_paid");
  expect(owner).not.toContain("create_payment_request");
});
