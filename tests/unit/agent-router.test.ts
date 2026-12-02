import { generateText } from "ai";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { normalize } from "../../src/lib/domain";
import { agentModel } from "../../src/server/agent/model";
import { routeTurn } from "../../src/server/agent/router";

beforeEach(() => {
  vi.stubEnv("AUTOSELL_MODEL_FIXTURE_PORT", undefined);
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

const route = (message: string, extra: Partial<Parameters<typeof routeTurn>[0]> = {}) =>
  routeTurn({ seller: false, message, normalized: normalize(message).trim(), nutritionInquiry: false, ...extra });

it.each([
  "Quán mở cửa lúc mấy giờ?", "Có món nào không có sữa không?", "Trà đào có topping gì?", "Quán ở đâu vậy?", "Trà vải còn hàng không?", "Cảm ơn nhé", "Trà sữa ô long có size L không?", "Sữa trong cà phê là sữa gì?",
])("sends the plain question %j to the fast model", message => {
  expect(route(message)).toEqual({ tier: "fast", reason: "question" });
});

it.each([
  "Cho mình 2 trà đào ít ngọt", "Đặt 1 cà phê sữa", "Mua thêm một bánh flan", "Chốt đơn nhé", "Như thường lệ nhé", "Bỏ trà đào ra khỏi giỏ hàng",
  "Có mã giảm giá nào không?", "Hủy đơn giúp mình", "Sửa đơn giúp mình",
])("sends the order or cart request %j to the strong model", message => {
  expect(route(message)).toEqual({ tier: "strong", reason: "order-words" });
});

it("keeps sellers, nutrition limits and long messages on the strong model", () => {
  expect(route("Doanh thu hôm nay?", { seller: true })).toEqual({ tier: "strong", reason: "seller" });
  expect(route("Món nào dưới 150 kcal?", { nutritionInquiry: true })).toEqual({ tier: "strong", reason: "nutrition" });
  expect(route("Mình muốn hỏi " + "rất nhiều điều ".repeat(30))).toEqual({ tier: "strong", reason: "long" });
});

function compatible(baseURL: string, fast?: string) {
  vi.stubEnv("LLM_PROVIDER", "openai-compatible");
  vi.stubEnv("OPENAI_COMPATIBLE_BASE_URL", baseURL);
  vi.stubEnv("OPENAI_COMPATIBLE_API_KEY", "test-key");
  vi.stubEnv("OPENAI_COMPATIBLE_MODEL_ID", "strong-model");
  vi.stubEnv("OPENAI_COMPATIBLE_FAST_MODEL_ID", fast);
}
async function requestBody(tier: "strong" | "fast") {
  const send = vi.fn(async (_url: RequestInfo | URL, _options?: RequestInit) => Response.json({
    choices: [{ message: { role: "assistant", content: "ok" }, finish_reason: "stop" }], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
  }));
  vi.stubGlobal("fetch", send);
  await generateText({ model: agentModel(tier), prompt: "hi", maxRetries: 0 });
  return JSON.parse(String(send.mock.calls[0][1]?.body)) as Record<string, unknown>;
}

it("uses the fast model id only for the fast tier, and falls back to the one model when it is not set", async () => {
  compatible("https://models.example.test/v1", "fast-model");
  expect(agentModel("fast").modelId).toBe("fast-model");
  expect(agentModel("strong").modelId).toBe("strong-model");
  expect(agentModel().modelId).toBe("strong-model");
  compatible("https://models.example.test/v1");
  expect(agentModel("fast").modelId).toBe("strong-model");
});

it("turns thinking off only against DeepSeek's own API", async () => {
  compatible("https://api.deepseek.com", "deepseek-flash");
  expect(await requestBody("fast")).toMatchObject({ model: "deepseek-flash", thinking: { type: "disabled" } });
  compatible("https://models.example.test/v1");
  expect(await requestBody("strong")).not.toHaveProperty("thinking");
});
