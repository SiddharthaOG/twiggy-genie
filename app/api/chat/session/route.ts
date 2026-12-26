import { NextResponse } from "next/server";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { getSessionUser } from "@/src/server/auth/session";
import { getDb } from "@/src/server/db/client";
import { conversations, messages, profiles } from "@/src/server/db/schema";

export const runtime = "nodejs";

export async function POST() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: { code: "UNAUTHORIZED", message: "Please log in." } }, { status: 401 });
  }

  const [profile] = await getDb().select().from(profiles)
    .where(eq(profiles.userId, user.id)).limit(1);
  if (!profile) return NextResponse.json({ error: { code: "PROFILE_REQUIRED" } }, { status: 409 });

  const [row] = await getDb().insert(conversations).values({
    userId: user.id,
    state: "IDLE",
    askedClarification: false,
    clarificationType: null,
    clarificationContext: null,
    constraints: { diet: profile.diet, exclude_allergens: profile.allergens }
  }).returning({ id: conversations.id });

  return NextResponse.json({ conversationId: row.id });
}

export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: { code: "UNAUTHORIZED" } }, { status: 401 });

  const parsed = z.object({ id: z.uuid() }).safeParse({
    id: new URL(request.url).searchParams.get("id")
  });
  if (!parsed.success) {
    return NextResponse.json({ error: { code: "VALIDATION_ERROR" } }, { status: 400 });
  }

  const [row] = await getDb().select({
    id: conversations.id,
    state: conversations.state,
    pendingRequiresHighValue: conversations.pendingRequiresHighValue,
    pendingAcknowledgements: conversations.pendingAcknowledgements,
    askedClarification: conversations.askedClarification,
    clarificationType: conversations.clarificationType,
    clarificationContext: conversations.clarificationContext
  }).from(conversations).where(and(
    eq(conversations.id, parsed.data.id),
    eq(conversations.userId, user.id)
  )).limit(1);

  if (!row) return NextResponse.json({ error: { code: "NOT_FOUND" } }, { status: 404 });

  const storedMessages = await getDb().select({
    id: messages.id,
    role: messages.role,
    content: messages.content
  }).from(messages).where(eq(messages.conversationId, row.id))
    .orderBy(asc(messages.createdAt));

  const history = storedMessages.map((message) => {
    const persistedParts = Array.isArray(message.content.parts) ? message.content.parts : [];
    const parts = persistedParts.length > 0
      ? persistedParts
      : typeof message.content.text === "string"
        ? [{ type: "text", text: message.content.text }]
        : [];
    return {
      id: message.id,
      role: message.role === "user" ? "user" : "assistant",
      parts
    };
  });

  return NextResponse.json({ ...row, messages: history });
}
