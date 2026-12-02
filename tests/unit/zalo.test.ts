import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Order } from "../../src/lib/domain";
import { notifyNewOrder, receiveZaloWebhook, zaloOrderText } from "../../src/server/zalo";

const order = (id: string, extra: Partial<Order> = {}) => ({
  id, code: "QH-ABC123", customerName: "Minh", note: "", status: "PENDING_CONFIRMATION", total: 52000,
  items: [{ quantity: 1, name: "Trà đào" }, { quantity: 2, name: "Bánh flan" }], ...extra,
}) as Order;

const reply = (body: unknown) => Promise.resolve(new Response(JSON.stringify(body)));

beforeEach(() => {
  vi.stubEnv("ZALO_BOT_TOKEN", "123:secret-token");
  vi.stubEnv("ZALO_CHAT_IDS", "chat-a, chat-b");
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it("lists the customer, lines, total and the inbox link", () => {
  const text = zaloOrderText(order("o1", { note: "ít đá" }), "https://shop.example");
  expect(text).toContain("QH-ABC123");
  expect(text).toContain("1 × Trà đào, 2 × Bánh flan");
  expect(text).toContain("52.000");
  expect(text).toContain("Ghi chú: ít đá");
  expect(text).toContain("https://shop.example/inbox");
});

it("says when the rules already confirmed the order", () => {
  expect(zaloOrderText(order("o2", { status: "CONFIRMED" }), "")).toContain("Đã tự xác nhận");
});

it("sends one message per chat and never repeats an order", async () => {
  const fetchMock = vi.fn(() => reply({ ok: true }));
  vi.stubGlobal("fetch", fetchMock);
  await notifyNewOrder(order("o3"));
  await notifyNewOrder(order("o3"));
  expect(fetchMock).toHaveBeenCalledTimes(2);
  const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
  expect(url).toBe("https://bot-api.zaloplatforms.com/bot123:secret-token/sendMessage");
  expect(JSON.parse(init.body as string)).toMatchObject({ chat_id: "chat-a" });
});

it("does nothing without a token or chat ids", async () => {
  const fetchMock = vi.fn(() => reply({ ok: true }));
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("ZALO_BOT_TOKEN", "");
  await notifyNewOrder(order("o4"));
  vi.stubEnv("ZALO_BOT_TOKEN", "123:secret-token");
  vi.stubEnv("ZALO_CHAT_IDS", "");
  await notifyNewOrder(order("o5"));
  expect(fetchMock).not.toHaveBeenCalled();
});

it("survives a failing send without throwing or logging the token", async () => {
  vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new Error("https://bot-api.zaloplatforms.com/bot123:secret-token/sendMessage down"))));
  await expect(notifyNewOrder(order("o6"))).resolves.toBeUndefined();
  expect(JSON.stringify((console.error as ReturnType<typeof vi.fn>).mock.calls)).not.toContain("secret-token");
});

it("logs the Zalo error code when the API refuses", async () => {
  vi.stubGlobal("fetch", vi.fn(() => reply({ ok: false, error_code: 422 })));
  await notifyNewOrder(order("o7"));
  expect(console.error).toHaveBeenCalledWith("Zalo sendMessage failed", 422);
});

const event = (chat_type = "PRIVATE", id = "chat-z") => Buffer.from(JSON.stringify({
  event_name: "message.text.received", message: { chat: { id, chat_type }, from: { id }, text: "xin chào" },
}));

it("replies to a private message with the chat id when the secret matches", async () => {
  vi.stubEnv("ZALO_WEBHOOK_SECRET", "12345678-secret");
  const fetchMock = vi.fn(() => reply({ ok: true }));
  vi.stubGlobal("fetch", fetchMock);
  await expect(receiveZaloWebhook(event(), "12345678-secret")).resolves.toEqual({ ok: true });
  const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
  expect(JSON.parse(init.body as string)).toMatchObject({ chat_id: "chat-z", text: expect.stringContaining("chat-z") });
});

it("rejects a wrong secret and an unconfigured webhook", async () => {
  vi.stubGlobal("fetch", vi.fn());
  await expect(receiveZaloWebhook(event(), "x")).rejects.toMatchObject({ status: 503 });
  vi.stubEnv("ZALO_WEBHOOK_SECRET", "12345678-secret");
  await expect(receiveZaloWebhook(event(), "wrong-secret-xx")).rejects.toMatchObject({ status: 403 });
  await expect(receiveZaloWebhook(event(), null)).rejects.toMatchObject({ status: 403 });
  expect(fetch).not.toHaveBeenCalled();
});

it("ignores group chats and stays silent when the reply limit is hit", async () => {
  vi.stubEnv("ZALO_WEBHOOK_SECRET", "12345678-secret");
  const fetchMock = vi.fn(() => reply({ ok: true }));
  vi.stubGlobal("fetch", fetchMock);
  await receiveZaloWebhook(event("GROUP"), "12345678-secret");
  await expect(receiveZaloWebhook(event(), "12345678-secret", async () => { throw new Error("limit"); })).resolves.toEqual({ ok: true });
  await expect(receiveZaloWebhook(Buffer.from("{"), "12345678-secret")).rejects.toMatchObject({ status: 400 });
  expect(fetchMock).not.toHaveBeenCalled();
});
