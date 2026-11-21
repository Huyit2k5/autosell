import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { stepCountIs, streamText } from "ai";
import { ZodError } from "zod";
import { CHAT_TOOL_LABELS, type ChatAction, type ChatEvent, type ChatProduct } from "../../lib/chat";
import { localDate, type Order } from "../../lib/domain";
import { db } from "../db";
import { latestChatOrder, type ChatActor } from "../drafts";
import { AppError } from "../errors";
import { agentActions } from "../schema";
import { conversationMessages, findConversation, finishRun, focusSellerOrder, startRun } from "./conversations";
import { agentLimits, bedrockModel } from "./model";
import { isDraftWrite } from "./policies";
import { createTools } from "./tools";

function actionMessage(error: unknown, actor: ChatActor) {
  if (error instanceof AppError) {
    const detail = error.detail as { reason?: string } | undefined;
    return actor.kind === "CUSTOMER" && detail?.reason === "STOCK" ? "Một món không còn đủ số lượng bạn yêu cầu." : error.message;
  }
  if (error instanceof ZodError) return "Thông tin công cụ chưa hợp lệ.";
  return "Chưa thực hiện được thao tác này. Vui lòng thử lại.";
}

function redactedInput(input: unknown) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return {};
  const source = input as Record<string, unknown>;
  return {
    hasQuery: typeof source.query === "string", hasReference: typeof source.reference === "string",
    itemCount: Array.isArray(source.items) ? source.items.length : undefined,
    hasPromotion: typeof source.promotionCode === "string",
  };
}

export async function openChat(actor: ChatActor, message: string, requestSignal: AbortSignal) {
  const limits = agentLimits();
  const model = bedrockModel();
  const requestId = randomUUID();
  const conversation = await findConversation(actor, true);
  if (!conversation) throw new AppError(503, "Chưa mở được hội thoại.");
  const [latest, system] = await Promise.all([
    latestChatOrder(actor, conversation.id),
    Promise.resolve(readFileSync(join(process.cwd(), "src", "server", "agent", "prompts", `${actor.kind.toLowerCase()}.md`), "utf8")),
  ]);
  const run = await startRun(actor, conversation.id, requestId, model.modelId, message, limits.dailyTokens);
  const controller = new AbortController();
  const signal = AbortSignal.any([requestSignal, controller.signal, AbortSignal.timeout(30000)]);
  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    start(output) {
      const emit = (event: ChatEvent) => {
        if (!controller.signal.aborted) output.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      };
      void (async () => {
        let text = "";
        let written: Order | undefined;
        let calls = 0;
        let writes = 0;
        let state: "OK" | "ERROR" | "ABORTED" = "OK";
        const usage = { input: 0, output: 0 };
        const observed = new Set<string>();

        async function audit(callId: string, tool: string, input: unknown, status: ChatAction["status"], elapsedMs: number) {
          await db.insert(agentActions).values({ runId: run.id, toolCallId: callId, tool, inputRedacted: redactedInput(input),
            resultStatus: status, elapsedMs }).onConflictDoNothing();
          if (actor.kind === "SELLER") emit({ type: "action", action: { id: `${requestId}:${callId}`, name: tool, status, elapsedMs } });
        }

        const tools = createTools(actor, conversation.id, requestId, async (name, callId, input, execute) => {
          const began = Date.now();
          if (observed.has(callId)) return { ok: false, message: "Công cụ này đã xử lý yêu cầu." };
          observed.add(callId);
          const write = isDraftWrite(name);
          const denied = signal.aborted || ++calls > limits.toolCalls || (write && writes > 0);
          if (denied) {
            await audit(callId, name, input, "REJECTED", 0);
            return { ok: false, message: "Đã đạt giới hạn thao tác của lượt này." };
          }
          if (write) writes++;
          if (actor.kind === "SELLER") emit({ type: "action", action: { id: `${requestId}:${callId}`, name, status: "RUNNING" } });
          else emit({ type: "progress", label: CHAT_TOOL_LABELS[name] });
          let result: unknown;
          try { result = await execute(); }
          catch (error) {
            await audit(callId, name, input, error instanceof AppError || error instanceof ZodError ? "REJECTED" : "ERROR", Date.now() - began);
            return { ok: false, message: actionMessage(error, actor) };
          }
          const order = write || name === "get_order" ? (result as { order?: Order }).order : undefined;
          if (write) written = order;
          await audit(callId, name, input, "OK", Date.now() - began);
          if (order) {
            if (actor.kind === "SELLER") await focusSellerOrder(actor, conversation.id, order.id);
            emit({ type: "order", order });
          }
          if (name === "search_products") {
            const products = (result as { products: ChatProduct[] }).products.map(({ id, sku, name, price, available }) => ({ id, sku, name, price, available }));
            if (products.length) emit({ type: "products", products });
          }
          return result;
        });

        try {
          const history = await conversationMessages(conversation.id, 12);
          let base = actor.kind === "SELLER" ? `${system}\nNgày hiện tại tại Việt Nam (YYYY-MM-DD): ${localDate()}.` : system;
          if (latest) base += `\nĐơn gần nhất của hội thoại (dữ liệu từ máy chủ): ${JSON.stringify({ id: latest.id, code: latest.code,
            version: latest.version, status: latest.status })}`;
          const result = streamText({
            model, system: base, tools,
            messages: history.map(row => ({ role: row.role === "USER" ? "user" : "assistant", content: row.content.slice(0, 1600) })),
            maxOutputTokens: 420, abortSignal: signal, maxRetries: 1,
            stopWhen: [stepCountIs(limits.toolCalls + 1), () => calls > limits.toolCalls || usage.input + usage.output >= run.reservation * 0.75],
            onStepFinish: async step => {
              usage.input += step.usage.inputTokens ?? 0;
              usage.output += step.usage.outputTokens ?? 0;
              for (const call of step.toolCalls) {
                if (observed.has(call.toolCallId)) continue;
                observed.add(call.toolCallId);
                calls++;
                await audit(call.toolCallId, Object.hasOwn(tools, call.toolName) ? call.toolName : "unknown_tool", null, "REJECTED", 0);
              }
            },
          });
          for await (const part of result.fullStream) {
            if (part.type === "text-delta") {
              text += part.text;
              emit({ type: "text", text: part.text });
            }
            if (part.type === "error") throw part.error;
            if (part.type === "abort") state = "ABORTED";
          }
          if (!text.trim() && state === "OK") {
            text = written ? `Đã lưu đơn ${written.code}, đang chờ cửa hàng xác nhận.` : "Em chưa có đủ thông tin để hoàn tất. Bạn có thể nói rõ món hoặc yêu cầu muốn xử lý không ạ?";
            emit({ type: "text", text });
          }
        } catch (error) {
          state = signal.aborted ? "ABORTED" : "ERROR";
          console.warn("Agent response failed", { requestId, runId: run.id, name: error instanceof Error ? error.name : "UnknownError" });
        } finally {
          if (state !== "OK") {
            const message = written ? `Đã lưu đơn ${written.code}. Trợ lý chưa trả lời đầy đủ.` : "Trợ lý chưa trả lời xong. Vui lòng thử lại.";
            if (!text.trim()) text = message;
            emit({ type: "error", message });
          }
          try { await finishRun(run.id, conversation.id, text, usage, state, Date.now() - run.createdAt.getTime()); }
          catch (error) {
            console.error("Agent run could not be saved", { requestId, runId: run.id, name: error instanceof Error ? error.name : "UnknownError" });
            emit({ type: "error", message: "Chưa lưu được phản hồi. Vui lòng tải lại hội thoại." });
          }
          if (!controller.signal.aborted) { emit({ type: "done" }); output.close(); }
        }
      })();
    },
    cancel() { controller.abort(); },
  });
  return { stream, requestId };
}
