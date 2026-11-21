import { createAmazonBedrock } from "@ai-sdk/amazon-bedrock";
import { fromNodeProviderChain } from "@aws-sdk/credential-providers";
import { AppError } from "../errors";

const credentials = fromNodeProviderChain();

export function bedrockModel() {
  const provider = process.env.LLM_PROVIDER ?? "bedrock";
  const modelId = process.env.BEDROCK_MODEL_ID?.trim();
  const fixturePort = Number(process.env.AUTOSELL_BEDROCK_FIXTURE_PORT);
  const origin = process.env.APP_ORIGIN;
  if (Number.isInteger(fixturePort) && fixturePort > 0 && fixturePort < 65536 && origin &&
    ["localhost", "127.0.0.1"].includes(new URL(origin).hostname)) {
    return createAmazonBedrock({
      region: "us-east-1", baseURL: `http://127.0.0.1:${fixturePort}`,
      accessKeyId: "local-fixture", secretAccessKey: "local-fixture-only",
    })("autosell-bedrock-fixture");
  }
  if (provider !== "bedrock" || !modelId) throw new AppError(503, "Trợ lý chưa được cấu hình mô hình Bedrock.");
  return createAmazonBedrock({
    region: process.env.AWS_REGION || "ap-southeast-1",
    credentialProvider: credentials,
  })(modelId);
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
