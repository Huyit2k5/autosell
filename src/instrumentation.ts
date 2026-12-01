// Next.js calls register() once per server start. Tracing stays off until Langfuse keys are configured.
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.LANGFUSE_SECRET_KEY) await import("./instrumentation.node");
}
