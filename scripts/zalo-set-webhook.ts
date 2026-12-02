import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd(), true);

// Usage: npm run zalo:webhook -- https://your-site.example (the bot then sends its events to /api/webhooks/zalo).
async function main() {
  const token = process.env.ZALO_BOT_TOKEN;
  const secret = process.env.ZALO_WEBHOOK_SECRET;
  const origin = (process.argv[2] ?? process.env.APP_ORIGIN ?? "").replace(/\/$/, "");
  if (!token || !secret) throw new Error("Hãy đặt ZALO_BOT_TOKEN và ZALO_WEBHOOK_SECRET trong .env.local trước.");
  if (!origin.startsWith("https://")) throw new Error("Cần địa chỉ HTTPS công khai, ví dụ: npm run zalo:webhook -- https://autosell-demo.io.vn");
  const response = await fetch(`https://bot-api.zaloplatforms.com/bot${token}/setWebhook`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ url: `${origin}/api/webhooks/zalo`, secret_token: secret }),
  });
  const body = await response.json().catch(() => null) as { ok?: boolean; description?: string; error_code?: number; result?: { url?: string; verification?: { ok?: boolean; outcome?: string; hint?: string } } } | null;
  if (!body?.ok) throw new Error(`Zalo trả lỗi ${body?.error_code ?? response.status}: ${body?.description ?? ""}`);
  console.log(`Webhook: ${body.result?.url ?? "?"}`);
  const check = body.result?.verification;
  console.log(check ? `Kiểm tra: ${check.ok ? "đạt" : "chưa đạt"} (${check.outcome ?? ""}) ${check.hint ?? ""}` : "Zalo chưa trả kết quả kiểm tra.");
}

main().catch(error => { console.error(error instanceof Error ? error.message : error); process.exit(1); });
