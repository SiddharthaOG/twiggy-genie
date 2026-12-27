import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { getDb } from "@/src/server/db/client";
import { profiles, sessions, users } from "@/src/server/db/schema";
import { normalizeAllergens, normalizeCity, normalizeDiet, SUPPORTED_CITIES } from "@/src/server/db/dataset-map";
import { getCityCenter } from "@/src/server/domain/location";
import { hashPassword } from "@/src/server/auth/password";
import { SESSION_COOKIE } from "@/src/server/auth/session";
import { createOpaqueToken, hashOpaqueToken } from "@/src/server/auth/tokens";
import { withDbConnectionRetry } from "@/src/server/db/retry";

export const runtime = "nodejs";

const schema = z.object({
  name: z.string().trim().min(1).max(80),
  email: z.email().max(254),
  password: z.string().min(10).max(128),
  city: z.string().min(1),
  diet: z.enum(["veg", "jain", "eggetarian", "nonveg"]),
  allergens: z.array(z.string()).default([]),
  budget: z.number().int().min(0).max(100000).default(500)
});

export async function POST(request: Request) {
  const isForm = !(request.headers.get("content-type") ?? "").includes("application/json");
  const raw = isForm ? Object.fromEntries(await request.formData()) : await request.json();
  const form = raw as Record<string, FormDataEntryValue | unknown>;
  const normalized = isForm ? {
    ...form,
    allergens: String(form.allergens ?? "").split(",").map((value) => value.trim()).filter(Boolean),
    budget: Number(form.budget ?? 500)
  } : raw;
  const parsed = schema.safeParse(normalized);
  if (!parsed.success) {
    const error = parsed.error.issues[0]?.message ?? "Invalid signup details.";
    return isForm ? new NextResponse(error, { status: 400 }) : NextResponse.json({ error }, { status: 400 });
  }
  const city = normalizeCity(parsed.data.city);
  if (!SUPPORTED_CITIES.includes(city as (typeof SUPPORTED_CITIES)[number])) {
    return isForm ? new NextResponse("City is not serviceable.", { status: 400 }) : NextResponse.json({ error: "City is not serviceable." }, { status: 400 });
  }
  const center = getCityCenter(city);
  if (!center) {
    return isForm ? new NextResponse("Restaurant data is not seeded.", { status: 503 }) : NextResponse.json({ error: "Restaurant data is not seeded." }, { status: 503 });
  }
  const email = parsed.data.email.toLowerCase();
  const [existing] = await withDbConnectionRetry(() =>
    getDb().select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1)
  );
  if (existing) {
    return isForm ? new NextResponse("An account with this email already exists.", { status: 409 }) : NextResponse.json({ error: "An account with this email already exists." }, { status: 409 });
  }

  const passwordHash = await hashPassword(parsed.data.password);
  const sessionToken = createOpaqueToken();
  const ttlDays = Math.max(1, Number(process.env.SESSION_TTL_DAYS ?? 30));
  const expiresAt = new Date(Date.now() + ttlDays * 24 * 60 * 60 * 1000);

  // Keep account, profile and session creation atomic: a transient database
  // failure must not leave a user row without its profile/session.
  const [user] = await getDb().transaction(async (tx) => {
    const [createdUser] = await tx.insert(users).values({
      name: parsed.data.name, email, passwordHash
    }).returning({ id: users.id });

    await tx.insert(profiles).values({
      userId: createdUser.id, address: null, city, diet: normalizeDiet(parsed.data.diet),
      allergens: normalizeAllergens(parsed.data.allergens), defaultBudget: parsed.data.budget,
      lat: center.lat, lng: center.lng
    });

    await tx.insert(sessions).values({
      userId: createdUser.id,
      tokenHash: hashOpaqueToken(sessionToken),
      expiresAt
    });

    return [createdUser];
  });

  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, sessionToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt
  });
  if (isForm) return NextResponse.redirect(new URL("/onboarding", request.url), 303);
  return NextResponse.json({ user: { id: user.id, name: parsed.data.name, email } }, { status: 201 });
}
