import { randomUUID } from "node:crypto";
import { afterAll, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";

const url = process.env.TEST_DATABASE_URL;
if (!url) throw new Error("Set TEST_DATABASE_URL to a migrated, seeded test database.");
process.env.DATABASE_URL = url;

const summarize = vi.fn(async () => ({ text: "- Khách hỏi về trà đào", usage: { inputTokens: 120, outputTokens: 30 } }));
vi.mock("ai", async importOriginal => ({ ...await importOriginal<typeof import("ai")>(), generateText: summarize }));
vi.mock("../../src/server/agent/model", () => ({ agentModel: () => ({ modelId: "mock-fast" }) }));

afterAll(async () => { await (await import("../../src/server/db")).closeDatabase(); });

it("folds old messages into a summary after a long session and keeps the most recent ones verbatim", async () => {
  const { db } = await import("../../src/server/db");
  const { agentRuns, conversations, guestSessions, messages, stores } = await import("../../src/server/schema");
  const { compactConversation, conversationMessages, findConversation } = await import("../../src/server/agent/conversations");
  const [store] = await db.select().from(stores).where(eq(stores.slug, "quan-ha"));
  const guestHash = randomUUID();
  await db.insert(guestSessions).values({ hash: guestHash, expires: new Date(Date.now() + 3600000) });
  const conversation = (await findConversation({ kind: "CUSTOMER", storeId: store.id, slug: store.slug, guestHash }, true))!;
  const add = (count: number, from = 0) => db.insert(messages).values(Array.from({ length: count }, (_, index) => ({
    conversationId: conversation.id, role: (index % 2 ? "ASSISTANT" : "USER") as "USER" | "ASSISTANT", content: `tin ${from + index}`,
    createdAt: new Date(Date.UTC(2026, 0, 1, 0, 0, from + index)) })));

  await add(10);
  await compactConversation(conversation.id, "CUSTOMER");
  expect(summarize).not.toHaveBeenCalled();

  await add(6, 10);
  await compactConversation(conversation.id, "CUSTOMER");
  expect(summarize).toHaveBeenCalledTimes(1);
  const [stored] = await db.select().from(conversations).where(eq(conversations.id, conversation.id));
  expect(stored.summary).toBe("- Khách hỏi về trà đào");
  expect((await conversationMessages(conversation.id, 50, true)).map(row => row.content)).toEqual(["tin 10", "tin 11", "tin 12", "tin 13", "tin 14", "tin 15"]);
  expect(await conversationMessages(conversation.id, 50)).toHaveLength(16);
  const [run] = await db.select().from(agentRuns).where(eq(agentRuns.conversationId, conversation.id));
  expect(run).toMatchObject({ model: "mock-fast", state: "OK", tokensIn: 120, tokensOut: 30 });

  await compactConversation(conversation.id, "CUSTOMER");
  expect(summarize).toHaveBeenCalledTimes(1);
});
