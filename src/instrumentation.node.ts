import { LangfuseSpanProcessor } from "@langfuse/otel";
import { NodeTracerProvider } from "@opentelemetry/sdk-trace-node";

const processor = new LangfuseSpanProcessor();
new NodeTracerProvider({ spanProcessors: [processor] }).register();
// Spans are batched; flush the last batch when Docker stops the container.
process.once("SIGTERM", () => { void processor.forceFlush(); });
