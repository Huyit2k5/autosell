import { generateText, stepCountIs, streamText, tool } from "ai";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { z } from "zod";
import { agentModel } from "../../src/server/agent/model";

beforeEach(() => {
  vi.stubEnv("AUTOSELL_BEDROCK_FIXTURE_PORT", undefined);
  vi.stubEnv("OPENAI_BASE_URL", undefined);
  vi.stubEnv("AWS_ENDPOINT_URL_BEDROCK_RUNTIME", undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const bedrockReply = {
  output: { message: { role: "assistant", content: [{ text: "Model ready" }] } },
  stopReason: "end_turn",
  usage: { inputTokens: 3, outputTokens: 2, totalTokens: 5 },
  metrics: { latencyMs: 1 },
};

it.each([
  {
    provider: "bedrock", modelEnv: "BEDROCK_MODEL_ID", keyEnv: "AWS_BEARER_TOKEN_BEDROCK",
    url: "https://bedrock-runtime.ap-southeast-1.amazonaws.com/model/test-model/converse",
    header: "Authorization", value: "Bearer test-key", response: bedrockReply,
  },
  {
    provider: "openai", modelEnv: "OPENAI_MODEL_ID", keyEnv: "OPENAI_API_KEY",
    url: "https://api.openai.com/v1/chat/completions",
    header: "Authorization", value: "Bearer test-key",
    response: { choices: [{ index: 0, message: { role: "assistant", content: "Model ready" }, finish_reason: "stop" }] },
  },
  {
    provider: "gemini", modelEnv: "GEMINI_MODEL_ID", keyEnv: "GEMINI_API_KEY",
    url: "https://generativelanguage.googleapis.com/v1beta/models/test-model:generateContent",
    header: "x-goog-api-key", value: "test-key",
    response: { candidates: [{ content: { role: "model", parts: [{ text: "Model ready" }] }, finishReason: "STOP" }] },
  },
])("uses the configured API key and model for $provider", async ({ provider, modelEnv, keyEnv, url, header, value, response }) => {
  vi.stubEnv("LLM_PROVIDER", provider);
  vi.stubEnv("AWS_REGION", "ap-southeast-1");
  vi.stubEnv(modelEnv, "test-model");
  vi.stubEnv(keyEnv, "test-key");
  const send = vi.fn(async (_url: RequestInfo | URL, _options?: RequestInit) => Response.json(response));
  vi.stubGlobal("fetch", send);

  const model = agentModel();
  expect(model.modelId).toBe("test-model");
  expect((await generateText({ model, prompt: "Ready?", maxRetries: 0 })).text).toBe("Model ready");
  expect(send).toHaveBeenCalledTimes(1);
  const [target, options] = send.mock.calls[0];
  expect(String(target)).toBe(url);
  expect(new Headers(options?.headers).get(header)).toBe(value);
});

it("uses SigV4 credentials for Bedrock when the API key is empty", async () => {
  vi.stubEnv("LLM_PROVIDER", undefined);
  vi.stubEnv("BEDROCK_MODEL_ID", "test-model");
  vi.stubEnv("AWS_BEARER_TOKEN_BEDROCK", "");
  vi.stubEnv("AWS_PROFILE", undefined);
  vi.stubEnv("AWS_ACCESS_KEY_ID", "local-test-access-key");
  vi.stubEnv("AWS_SECRET_ACCESS_KEY", "local-test-secret-key");
  vi.stubEnv("AWS_SESSION_TOKEN", undefined);
  const send = vi.fn(async (_url: RequestInfo | URL, _options?: RequestInit) => Response.json(bedrockReply));
  vi.stubGlobal("fetch", send);

  await generateText({ model: agentModel(), prompt: "Ready?", maxRetries: 0 });
  const [, options] = send.mock.calls[0];
  expect(new Headers(options?.headers).get("authorization")).toMatch(/^AWS4-HMAC-SHA256 Credential=local-test-access-key\//);
});

function setCompatibleEnv() {
  vi.stubEnv("LLM_PROVIDER", "openai-compatible");
  vi.stubEnv("OPENAI_COMPATIBLE_BASE_URL", "https://models.example.test/v1/");
  vi.stubEnv("OPENAI_COMPATIBLE_API_KEY", "company-test-key");
  vi.stubEnv("OPENAI_COMPATIBLE_MODEL_ID", "test-model");
}

function sse(...events: unknown[]) {
  return new Response(events.map(event => "data: " + JSON.stringify(event) + "\n\n").join("") + "data: [DONE]\n\n", {
    headers: { "Content-Type": "text/event-stream" },
  });
}

it("round-trips a streamed tool call through an OpenAI-compatible endpoint", async () => {
  setCompatibleEnv();
  const usage = { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 };
  const send = vi.fn(async (_url: RequestInfo | URL, _options?: RequestInit) => sse({
    choices: [{ delta: { content: "Catalog is available." }, finish_reason: "stop" }], usage,
  })).mockImplementationOnce(async () => sse(
    { choices: [{ delta: { tool_calls: [{ index: 0, id: "check-1", type: "function",
      function: { name: "check_catalog", arguments: '{"code":"SMOKE"}' } }] }, finish_reason: null }] },
    { choices: [{ delta: {}, finish_reason: "tool_calls" }], usage },
  ));
  vi.stubGlobal("fetch", send);
  const check = vi.fn(async () => ({ available: true }));
  const result = streamText({
    model: agentModel(),
    prompt: "Check the catalog.",
    tools: { check_catalog: tool({ inputSchema: z.object({ code: z.literal("SMOKE") }), execute: check }) },
    stopWhen: stepCountIs(2),
    maxRetries: 0,
  });

  expect(await result.text).toBe("Catalog is available.");
  expect(await result.totalUsage).toMatchObject({ inputTokens: 20, outputTokens: 10 });
  expect(check).toHaveBeenCalledTimes(1);
  expect(send).toHaveBeenCalledTimes(2);
  for (const [url, options] of send.mock.calls) {
    expect(String(url)).toBe("https://models.example.test/v1/chat/completions");
    expect(new Headers(options?.headers).get("authorization")).toBe("Bearer company-test-key");
    expect(JSON.parse(String(options?.body))).toMatchObject({ model: "test-model", stream: true, stream_options: { include_usage: true } });
  }
  expect(JSON.parse(String(send.mock.calls[1][1]?.body)).messages).toContainEqual({
    role: "tool", tool_call_id: "check-1", content: '{"available":true}',
  });
});

it("fails early with the missing setting or an invalid base URL", () => {
  setCompatibleEnv();
  vi.stubEnv("OPENAI_COMPATIBLE_API_KEY", " ");
  expect(() => agentModel()).toThrow("OPENAI_COMPATIBLE_API_KEY");
  vi.stubEnv("OPENAI_COMPATIBLE_BASE_URL", "https://embedded:secret@models.example.test/v1");
  expect(() => agentModel()).toThrow("OPENAI_COMPATIBLE_BASE_URL");
  vi.stubEnv("LLM_PROVIDER", "unknown");
  expect(() => agentModel()).toThrow("LLM_PROVIDER");
});

it("keeps the loopback fixture isolated from configured provider keys", async () => {
  vi.stubEnv("LLM_PROVIDER", "openai");
  vi.stubEnv("AUTOSELL_BEDROCK_FIXTURE_PORT", "39001");
  vi.stubEnv("APP_ORIGIN", "http://localhost:3100");
  vi.stubEnv("AWS_BEARER_TOKEN_BEDROCK", "real-key-placeholder");
  const send = vi.fn(async (_url: RequestInfo | URL, _options?: RequestInit) => Response.json(bedrockReply));
  vi.stubGlobal("fetch", send);

  const model = agentModel();
  expect(model.modelId).toBe("autosell-bedrock-fixture");
  await generateText({ model, prompt: "Ready?", maxRetries: 0 });
  const [target, options] = send.mock.calls[0];
  expect(String(target)).toBe("http://127.0.0.1:39001/model/autosell-bedrock-fixture/converse");
  expect(new Headers(options?.headers).get("authorization")).toBe("Bearer local-fixture-only");
});
