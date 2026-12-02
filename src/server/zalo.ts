import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { money, type Order } from "../lib/domain";
import { AppError } from "./errors";

const notified = new Set<string>(); // shortcut: per process, so a restart may repeat the message for a retried order

export function zaloOrderText(order: Order, origin = process.env.APP_ORIGIN ?? "") {
  const lines = [
    `Đơn mới ${order.code}`,
    `Khách: ${order.customerName}`,
    order.items.map(item => `${item.quantity} × ${item.name}`).join(", "),
    `Tổng: ${money(order.total)}`,
  ];
  if (order.note) lines.push(`Ghi chú: ${order.note}`);
  lines.push(order.status === "CONFIRMED" ? "Đã tự xác nhận (khách quen)." : "Đang chờ quán xác nhận.");
  if (origin) lines.push(`Mở hộp đơn: ${origin}/inbox`);
  return lines.join("\n").slice(0, 2000);
}

async function sendText(token: string, chat_id: string, text: string) {
  try {
    const response = await fetch(`${process.env.ZALO_API_BASE ?? "https://bot-api.zaloplatforms.com"}/bot${token}/sendMessage`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id, text }), signal: AbortSignal.timeout(5000),
    });
    const result = await response.json().catch(() => null) as { ok?: boolean; error_code?: number } | null;
    if (!result?.ok) console.error("Zalo sendMessage failed", result?.error_code ?? response.status);
  } catch (error) {
    console.error("Zalo sendMessage failed", error instanceof Error ? error.name : "error");
  }
}

// Never throws and never delays the order: a missing token or a failed send just means no message.
export async function notifyNewOrder(order: Order) {
  const token = process.env.ZALO_BOT_TOKEN;
  const chats = (process.env.ZALO_CHAT_IDS ?? "").split(",").map(id => id.trim()).filter(Boolean);
  if (!token || !chats.length || notified.has(order.id)) return;
  notified.add(order.id);
  if (notified.size > 500) notified.delete(notified.values().next().value as string);
  const text = zaloOrderText(order);
  await Promise.all(chats.map(chat => sendText(token, chat, text)));
}

const textEvent = z.looseObject({
  event_name: z.literal("message.text.received"),
  message: z.looseObject({ chat: z.looseObject({ id: z.string().min(1).max(100), chat_type: z.string().optional() }) }),
});

// Zalo sends back the secret chosen in setWebhook as a header; a private message is answered with its own chat id.
export async function receiveZaloWebhook(raw: Buffer, supplied: string | null, allowReply: (chatId: string) => Promise<void> = async () => {}) {
  const secret = process.env.ZALO_WEBHOOK_SECRET;
  if (!secret || Buffer.byteLength(secret) < 8) throw new AppError(503, "Zalo Bot chưa được cấu hình.");
  const given = Buffer.from(supplied ?? ""), expected = Buffer.from(secret);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) throw new AppError(403, "Mã bí mật webhook Zalo không hợp lệ.");
  let untrusted: unknown;
  try { untrusted = JSON.parse(raw.toString("utf8")); } catch { throw new AppError(400, "Dữ liệu webhook Zalo không hợp lệ."); }
  const event = textEvent.safeParse(untrusted);
  const token = process.env.ZALO_BOT_TOKEN;
  if (event.success && token && event.data.message.chat.chat_type === "PRIVATE") {
    const chatId = event.data.message.chat.id;
    try { await allowReply(chatId); } catch { return { ok: true }; }
    await sendText(token, chatId, `Mã chat Zalo của bạn là ${chatId}. Nhờ chủ quán thêm mã này vào ZALO_CHAT_IDS để nhận thông báo đơn mới.`);
  }
  return { ok: true };
}
