import type { ChatActor } from "../drafts";

const customerTools = ["search_products", "get_product_options", "get_product_stock", "get_applicable_promotions",
  "calculate_cart", "recommend_combos", "create_draft_order", "update_draft_order", "get_order"] as const;
const ownerTools = [...customerTools, "get_sales_summary"] as const;
export type AgentTool = typeof ownerTools[number];

export function allowedTools(actor: Pick<ChatActor, "kind"> & { role?: "OWNER" | "STAFF" }): readonly AgentTool[] {
  return actor.kind === "SELLER" && actor.role === "OWNER" ? ownerTools : customerTools;
}

export const isDraftWrite = (name: AgentTool) => name === "create_draft_order" || name === "update_draft_order";
