import { NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { getDb } from "@/src/server/db/client";
import { profiles, users } from "@/src/server/db/schema";
import { normalizeAllergens, normalizeCity, normalizeDiet, SUPPORTED_CITIES } from "@/src/server/db/dataset-map";
import { getCityCenter } from "@/src/server/domain/location";
import { hashPassword } from "@/src/server/auth/password";
import { createSession } from "@/src/server/auth/session";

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
  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message }, { status: 400 });
  const city = normalizeCity(parsed.data.city);
  if (!SUPPORTED_CITIES.includes(city as (typeof SUPPORTED_CITIES)[number])) {
    return NextResponse.json({ error: "City is not serviceable." }, { status: 400 });
  }
  const center = await getCityCenter(city);
  if (!center) return NextResponse.json({ error: "Restaurant data is not seeded." }, { status: 503 });
  const email = parsed.data.email.toLowerCase();
  const [existing] = await getDb().select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
  if (existing) return NextResponse.json({ error: "An account with this email already exists." }, { status: 409 });

  const passwordHash = await hashPassword(parsed.data.password);
  const [user] = await getDb().insert(users).values({
    name: parsed.data.name, email, passwordHash
  }).returning({ id: users.id });
  await getDb().insert(profiles).values({
    userId: user.id, address: null, city, diet: normalizeDiet(parsed.data.diet),
    allergens: normalizeAllergens(parsed.data.allergens), defaultBudget: parsed.data.budget,
    lat: center.lat, lng: center.lng
  });
  await createSession(user.id);
  return NextResponse.json({ user: { id: user.id, name: parsed.data.name, email } }, { status: 201 });
}
