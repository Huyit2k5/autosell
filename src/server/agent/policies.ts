import type { ChatActor } from "../drafts";

const customerTools = ["search_products", "get_product_options", "get_product_stock", "get_applicable_promotions",
  "calculate_cart", "get_store_faq", "recommend_combos", "create_draft_order", "update_draft_order", "get_order"] as const;
const sellerTools = [...customerTools, "get_customer"] as const;
const ownerTools = [...sellerTools, "get_sales_summary"] as const;
export type AgentTool = typeof ownerTools[number];

export function allowedTools(actor: Pick<ChatActor, "kind"> & { role?: "OWNER" | "STAFF" }): readonly AgentTool[] {
  if (actor.kind === "CUSTOMER") return customerTools;
  return actor.role === "OWNER" ? ownerTools : sellerTools;
}

export const isDraftWrite = (name: AgentTool) => name === "create_draft_order" || name === "update_draft_order";
