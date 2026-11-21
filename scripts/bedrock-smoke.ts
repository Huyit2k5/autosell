import { loadEnvConfig } from "@next/env";
import { generateText, tool } from "ai";
import { z } from "zod";
import { bedrockModel } from "../src/server/agent/model";

loadEnvConfig(process.cwd(), true);

async function main() {
  const model = bedrockModel();
  let calls = 0;
  const result = await generateText({
    model,
    prompt: "Call the check_catalog tool with the code SMOKE exactly once.",
    tools: { check_catalog: tool({
      description: "Check the catalog connection using a test SKU.",
      inputSchema: z.strictObject({ code: z.literal("SMOKE") }),
      execute: async () => { calls += 1; return { available: true }; },
    }) },
    toolChoice: { type: "tool", toolName: "check_catalog" },
    maxOutputTokens: 128,
    maxRetries: 0,
    abortSignal: AbortSignal.timeout(25000),
  });
  if (calls !== 1 || result.toolResults.length !== 1) throw new Error("Bedrock did not call the sample tool exactly once.");
  console.log(JSON.stringify({ model: model.modelId, toolCalls: calls, usage: result.totalUsage }));
}

main().catch(error => {
  console.error(`Bedrock smoke failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
