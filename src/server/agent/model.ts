import { createAmazonBedrock } from "@ai-sdk/amazon-bedrock";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { fromNodeProviderChain } from "@aws-sdk/credential-providers";
import { AppError } from "../errors";

const credentials = fromNodeProviderChain();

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

export function agentModel() {
  const provider = process.env.LLM_PROVIDER?.trim().toLowerCase() || "bedrock";
  const fixturePort = Number(process.env.AUTOSELL_BEDROCK_FIXTURE_PORT);
  const origin = URL.parse(process.env.APP_ORIGIN || "");
  if (Number.isInteger(fixturePort) && fixturePort > 0 && fixturePort < 65536 && origin &&
    ["localhost", "127.0.0.1"].includes(origin.hostname)) {
    return createAmazonBedrock({
      region: "us-east-1", baseURL: `http://127.0.0.1:${fixturePort}`,
      apiKey: "local-fixture-only",
    })("autosell-bedrock-fixture");
  }

  switch (provider) {
    case "bedrock":
      return createAmazonBedrock({ region: process.env.AWS_REGION?.trim() || "ap-southeast-1",
        apiKey: process.env.AWS_BEARER_TOKEN_BEDROCK?.trim(), credentialProvider: credentials })(requiredSetting("BEDROCK_MODEL_ID"));
    case "openai":
      return createOpenAI({ apiKey: requiredSetting("OPENAI_API_KEY") }).chat(requiredSetting("OPENAI_MODEL_ID"));
    case "gemini":
      return createGoogleGenerativeAI({ apiKey: requiredSetting("GEMINI_API_KEY") })(requiredSetting("GEMINI_MODEL_ID"));
    case "openai-compatible":
      return createOpenAICompatible({ name: "openai-compatible", baseURL: compatibleBaseURL(),
        apiKey: requiredSetting("OPENAI_COMPATIBLE_API_KEY"), includeUsage: true })(requiredSetting("OPENAI_COMPATIBLE_MODEL_ID"));
    default:
      throw new AppError(503, "LLM_PROVIDER phải là bedrock, openai, gemini hoặc openai-compatible.");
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
