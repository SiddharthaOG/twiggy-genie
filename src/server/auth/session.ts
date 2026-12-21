import { and, eq, gt } from "drizzle-orm";
import { cookies } from "next/headers";
import { getDb } from "../db/client";
import { sessions, users, profiles } from "../db/schema";
import { hashOpaqueToken, createOpaqueToken } from "./tokens";

export const SESSION_COOKIE = "twiggy_session";

export async function createSession(userId: string): Promise<void> {
  const token = createOpaqueToken();
  const ttlDays = Math.max(1, Number(process.env.SESSION_TTL_DAYS ?? 30));
  const expiresAt = new Date(Date.now() + ttlDays * 24 * 60 * 60 * 1000);
  await getDb().insert(sessions).values({ userId, tokenHash: hashOpaqueToken(token), expiresAt });
  const store = await cookies();
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt
  });
}

export async function destroySession(): Promise<void> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) {
    await getDb().delete(sessions).where(eq(sessions.tokenHash, hashOpaqueToken(token)));
  }
  store.delete(SESSION_COOKIE);
}

export async function getSessionUser() {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const [row] = await getDb().select({
    id: users.id, email: users.email, name: users.name,
    city: profiles.city, diet: profiles.diet, allergens: profiles.allergens,
    defaultBudget: profiles.defaultBudget, address: profiles.address
  }).from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .leftJoin(profiles, eq(profiles.userId, users.id))
    .where(and(
      eq(sessions.tokenHash, hashOpaqueToken(token)),
      gt(sessions.expiresAt, new Date())
    ))
    .limit(1);
  return row ?? null;
}
