import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { AppError } from "../errors";

function requiredSetting(name: string) {
  const value = process.env[name]?.trim();
  if (!value) throw new AppError(503, `Trợ lý chưa được cấu hình ${name}.`);
  return value;
}

function compatibleBaseURL() {
  const configured = requiredSetting("OPENAI_COMPATIBLE_BASE_URL");
  const url = URL.parse(configured);
  if (!url || !["https:", "http:"].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new AppError(503, "OPENAI_COMPATIBLE_BASE_URL phải là địa chỉ HTTP hoặc HTTPS của API.");
  }
  return url.href.replace(/\/+$/, "");
}

// "fast" is the cheaper model for plain questions; without OPENAI_COMPATIBLE_FAST_MODEL_ID, or on another provider, both tiers use the one configured model.
export type ModelTier = "strong" | "fast";

export function agentModel(tier: ModelTier = "strong") {
  const provider = process.env.LLM_PROVIDER?.trim().toLowerCase() || "openai-compatible";
  const fixturePort = Number(process.env.AUTOSELL_MODEL_FIXTURE_PORT);
  const origin = URL.parse(process.env.APP_ORIGIN || "");
  if (Number.isInteger(fixturePort) && fixturePort > 0 && fixturePort < 65536 && origin &&
    ["localhost", "127.0.0.1"].includes(origin.hostname)) {
    return createOpenAICompatible({ name: "openai-compatible", baseURL: `http://127.0.0.1:${fixturePort}`,
      apiKey: "local-fixture-only", includeUsage: true })("autosell-model-fixture");
  }

  switch (provider) {
    case "openai":
      return createOpenAI({ apiKey: requiredSetting("OPENAI_API_KEY") }).chat(requiredSetting("OPENAI_MODEL_ID"));
    case "gemini":
      return createGoogleGenerativeAI({ apiKey: requiredSetting("GEMINI_API_KEY") })(requiredSetting("GEMINI_MODEL_ID"));
    case "openai-compatible": {
      const baseURL = compatibleBaseURL();
      // DeepSeek's own API thinks by default and then insists on reasoning_content coming back on every tool turn, which the SDK does not send.
      const deepseek = new URL(baseURL).hostname === "api.deepseek.com";
      const fast = tier === "fast" ? process.env.OPENAI_COMPATIBLE_FAST_MODEL_ID?.trim() : undefined;
      return createOpenAICompatible({ name: "openai-compatible", baseURL, apiKey: requiredSetting("OPENAI_COMPATIBLE_API_KEY"), includeUsage: true,
        ...(deepseek ? { transformRequestBody: body => ({ ...body, thinking: { type: "disabled" } }) } : {}),
      })(fast || requiredSetting("OPENAI_COMPATIBLE_MODEL_ID"));
    }
    default:
      throw new AppError(503, "LLM_PROVIDER phải là openai, gemini hoặc openai-compatible.");
  }
}

function integerSetting(name: string, fallback: number, min: number, max: number) {
  const value = Number(process.env[name] || fallback);
  if (!Number.isSafeInteger(value) || value < min || value > max) throw new AppError(503, `Cấu hình ${name} không hợp lệ.`);
  return value;
}

export const agentLimits = () => ({
  toolCalls: integerSetting("MAX_TOOL_CALLS_PER_TURN", 6, 1, 6),
  dailyTokens: integerSetting("DAILY_TOKEN_BUDGET", 200000, 1, 100000000),
});
