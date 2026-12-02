import type { ChatActor } from "../drafts";

const readTools = ["search_products", "get_product_options", "get_product_stock", "get_applicable_promotions",
  "calculate_cart", "get_store_faq", "recommend_combos", "get_order", "get_nutrition_breakdown"] as const;
// Customers only fill their own cart; the order is placed by the customer on the cart page.
const customerTools = [...readTools, "set_cart", "remember_preference", "list_my_orders"] as const;
const sellerTools = [...readTools, "create_draft_order", "update_draft_order", "get_customer"] as const;
const ownerTools = [...sellerTools, "get_sales_summary", "propose_stock_change", "propose_new_product"] as const;
export type AgentTool = typeof ownerTools[number] | typeof customerTools[number];

export function allowedTools(actor: Pick<ChatActor, "kind"> & { role?: "OWNER" | "STAFF" }): readonly AgentTool[] {
  if (actor.kind === "CUSTOMER") return customerTools;
  return actor.role === "OWNER" ? ownerTools : sellerTools;
}

export const isDraftWrite = (name: AgentTool) => name === "create_draft_order" || name === "update_draft_order" || name === "set_cart";
