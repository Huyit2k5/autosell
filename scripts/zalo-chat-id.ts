import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd(), true);

// Prints the chat id of whoever messages the bot next; getUpdates only works while no webhook is set.
async function main() {
  const token = process.env.ZALO_BOT_TOKEN;
  if (!token) throw new Error("Hãy đặt ZALO_BOT_TOKEN trong .env.local trước.");
  console.log("Đang chờ: hãy nhắn một tin bất kỳ cho bot trên Zalo (tối đa 5 phút).");
  const until = Date.now() + 5 * 60 * 1000;
  while (Date.now() < until) {
    const response = await fetch(`https://bot-api.zaloplatforms.com/bot${token}/getUpdates`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ timeout: 30 }),
    });
    const body = await response.json().catch(() => null) as { ok?: boolean; error_code?: number; description?: string; result?: { message?: { chat?: { id?: string }; from?: { display_name?: string } } } } | null;
    const chat = body?.result?.message?.chat;
    if (body?.ok && chat?.id) {
      console.log(`Chat id: ${chat.id} (${body.result?.message?.from?.display_name ?? "?"}). Đặt vào ZALO_CHAT_IDS trong .env, nhiều người thì cách nhau bằng dấu phẩy.`);
      return;
    }
    if (body?.error_code && body.error_code !== 408) throw new Error(`Zalo trả lỗi ${body.error_code}: ${body.description ?? ""}`);
  }
  console.log("Hết thời gian chờ, chưa nhận được tin nào.");
}

main().catch(error => { console.error(error instanceof Error ? error.message : error); process.exit(1); });
