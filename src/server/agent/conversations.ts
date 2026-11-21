import { and, eq } from "drizzle-orm";
import { db } from "../db";
import type { ChatActor } from "../drafts";
import { conversations } from "../schema";

const scope = (actor: ChatActor) => and(eq(conversations.storeId, actor.storeId), eq(conversations.channel, actor.kind),
  actor.kind === "CUSTOMER" ? eq(conversations.guestHash, actor.guestHash) : eq(conversations.sellerId, actor.sellerId));

export async function findConversation(actor: ChatActor, create = false) {
  if (create) await db.insert(conversations).values({ storeId: actor.storeId, channel: actor.kind,
    guestHash: actor.kind === "CUSTOMER" ? actor.guestHash : null,
    sellerId: actor.kind === "SELLER" ? actor.sellerId : null,
  }).onConflictDoNothing();
  const [conversation] = await db.select().from(conversations).where(scope(actor));
  return conversation;
}
