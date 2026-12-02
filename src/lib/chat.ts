import type { CartItem, Order } from "./domain";
import type { NutritionEstimate } from "./nutrition";

export const CHAT_TOOL_LABELS: Readonly<Record<string, string>> = {
  search_products: "Tra món", get_product_options: "Kiểm tra tùy chọn", get_product_stock: "Kiểm tra món còn bán",
  get_applicable_promotions: "Tìm mã giảm giá", calculate_cart: "Tính tiền", create_draft_order: "Chuẩn bị đơn",
  update_draft_order: "Cập nhật đơn", get_order: "Đọc trạng thái đơn", get_sales_summary: "Đọc báo cáo",
  recommend_combos: "Tìm combo theo ngân sách", get_customer: "Tra khách và lịch sử mua",
  get_store_faq: "Đọc thông tin cửa hàng", get_nutrition_breakdown: "Xem calo từng nguyên liệu", set_cart: "Cập nhật giỏ hàng", remember_preference: "Ghi nhớ sở thích", list_my_orders: "Xem đơn đã đặt",
  propose_stock_change: "Đề xuất chỉnh tồn kho", propose_new_product: "Đề xuất món mới",
  unknown_tool: "Yêu cầu công cụ ngoài phạm vi",
};

export type ChatProduct = { id: string; sku: string; name: string; price: number; available: boolean; estimate?: NutritionEstimate };
export type ChatMessage = { id: string; role: "USER" | "ASSISTANT"; content: string };
export type ChatAction = { id: string; name: string; status: "RUNNING" | "OK" | "REJECTED" | "ERROR"; elapsedMs?: number };
export type ChatSession = { id: string; title: string; updatedAt: string };
export type ChatState = { conversationId: string | null; messages: ChatMessage[]; order: Order | null; actions?: ChatAction[]; sessions: ChatSession[] };
// The assistant only proposes; the owner's tap on the card sends the real request to the products API.
export type ChatProposal =
  | { kind: "STOCK"; productId: string; name: string; stock: number; delta: number; reason: string }
  | { kind: "PRODUCT"; name: string; category: string; price: number; description: string; sku: string; initialStock: number; payload: Record<string, unknown> };
export type ChatEvent =
  | { type: "text"; text: string }
  | { type: "action"; action: ChatAction }
  | { type: "progress"; label: string }
  | { type: "products"; products: ChatProduct[] }
  | { type: "order"; order: Order }
  | { type: "cart"; items: CartItem[] }
  | { type: "proposal"; proposal: ChatProposal }
  | { type: "error"; message: string }
  | { type: "done" };
