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
  const isForm = !(request.headers.get("content-type") ?? "").includes("application/json");
  const raw = isForm ? Object.fromEntries(await request.formData()) : await request.json();
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const message = "Invalid email or password.";
    return isForm ? new NextResponse(message, { status: 400 }) : NextResponse.json({ error: message }, { status: 400 });
  }
  const [user] = await getDb().select().from(users).where(eq(users.email, parsed.data.email.toLowerCase())).limit(1);
  if (!user?.passwordHash || !(await verifyPassword(parsed.data.password, user.passwordHash))) {
    const message = "Invalid email or password.";
    return isForm ? new NextResponse(message, { status: 401 }) : NextResponse.json({ error: message }, { status: 401 });
  }
  await createSession(user.id);
  if (isForm) return NextResponse.redirect(new URL("/genie", request.url), 303);
  return NextResponse.json({ user: { id: user.id, name: user.name, email: user.email } });
}
