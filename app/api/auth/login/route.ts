import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/src/server/db/client";
import { users } from "@/src/server/db/schema";
import { verifyPassword } from "@/src/server/auth/password";
import { createSession } from "@/src/server/auth/session";

export const runtime = "nodejs";

const schema = z.object({ email: z.email(), password: z.string().min(1) });

export async function POST(request: Request) {
  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: "Invalid email or password." }, { status: 400 });
  const [user] = await getDb().select().from(users).where(eq(users.email, parsed.data.email.toLowerCase())).limit(1);
  if (!user?.passwordHash || !(await verifyPassword(parsed.data.password, user.passwordHash))) {
    return NextResponse.json({ error: "Invalid email or password." }, { status: 401 });
  }
  await createSession(user.id);
  return NextResponse.json({ user: { id: user.id, name: user.name, email: user.email } });
}
