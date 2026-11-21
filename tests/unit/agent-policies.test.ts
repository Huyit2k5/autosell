import { expect, it } from "vitest";
import { allowedTools } from "../../src/server/agent/policies";

it("exposes only catalog and draft tools to the customer", () => {
  expect(allowedTools({ kind: "CUSTOMER" })).toEqual([
    "search_products", "get_product_options", "get_product_stock", "get_applicable_promotions",
    "calculate_cart", "get_store_faq", "recommend_combos", "create_draft_order", "update_draft_order", "get_order",
  ]);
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
