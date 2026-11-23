import { loadEnvConfig } from "@next/env";
import { stepCountIs, streamText, tool } from "ai";
import { z } from "zod";
import { agentModel } from "../src/server/agent/model";
import { AppError } from "../src/server/errors";

loadEnvConfig(process.cwd(), true);

async function main() {
  const model = agentModel();
  let calls = 0;
  const result = streamText({
    model,
    prompt: "Call check_catalog with the code SMOKE exactly once. Then say whether the catalog is available using the result.",
    tools: { check_catalog: tool({
      description: "Check the catalog connection using a test SKU.",
      inputSchema: z.strictObject({ code: z.literal("SMOKE") }),
      execute: async () => { calls += 1; return { available: true }; },
    }) },
    stopWhen: stepCountIs(2),
    maxOutputTokens: 256,
    maxRetries: 0,
    abortSignal: AbortSignal.timeout(25000),
  });
  for await (const part of result.fullStream) {
    if (part.type === "error") throw part.error;
    if (part.type === "abort") throw new AppError(504, "Lượt kiểm tra model đã hết thời gian.");
  }
  if (calls !== 1 || !(await result.text).trim()) {
    throw new AppError(502, "Model cần gọi tool thử đúng một lần và trả lời sau khi nhận kết quả.");
  }
  console.log(JSON.stringify({ provider: model.provider, model: model.modelId, toolCalls: calls, streamedAnswer: true, usage: await result.totalUsage }));
}

main().catch(error => {
  const status = typeof error?.statusCode === "number" ? ` HTTP ${error.statusCode}` : "";
  const detail = error instanceof AppError ? error.message : error instanceof Error ? error.name : "Unknown error";
  console.error(`AI smoke failed${status} (${detail})`);
  process.exitCode = 1;
});
