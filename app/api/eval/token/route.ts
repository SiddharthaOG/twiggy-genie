import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/src/server/db/client";
import { apiTokens, profiles, users } from "@/src/server/db/schema";
import { normalizeAllergens, normalizeCity, normalizeDiet, SUPPORTED_CITIES } from "@/src/server/db/dataset-map";
import { getCityCenter } from "@/src/server/domain/location";
import { createOpaqueToken, hashOpaqueToken } from "@/src/server/auth/tokens";
import { withDbConnectionRetry } from "@/src/server/db/retry";

export const runtime = "nodejs";

const tokenProfileSchema = z.object({
  diet: z.enum(["veg", "jain", "eggetarian", "nonveg"]),
  allergens: z.array(z.string().min(1).max(80)).default([]),
  city: z.string().min(1).max(80),
  budget: z.number().int().nonnegative().max(100000).optional()
});

export async function POST(request: Request) {
  try {
    const parsed = tokenProfileSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({ error: { code: "VALIDATION_ERROR", message: parsed.error.issues[0]?.message ?? "Invalid profile." } }, { status: 400 });
    }
    const city = normalizeCity(parsed.data.city);
    if (!SUPPORTED_CITIES.includes(city as (typeof SUPPORTED_CITIES)[number])) {
      return NextResponse.json({ error: { code: "NOT_SERVICEABLE", message: "City is not serviceable." } }, { status: 400 });
    }
    const center = getCityCenter(city);
    if (!center) {
      return NextResponse.json({ error: { code: "DATASET_NOT_SEEDED", message: "Restaurant dataset must be seeded before issuing evaluation tokens." } }, { status: 503 });
    }

    const userId = randomUUID();
    const rawToken = createOpaqueToken();
    const expiresAt = new Date(process.env.EVAL_TOKEN_EXPIRY ?? "2027-02-15T00:00:00.000Z");
    if (!Number.isFinite(expiresAt.getTime()) || expiresAt < new Date("2027-02-15T00:00:00.000Z")) {
      throw new Error("EVAL_TOKEN_EXPIRY must be on or after 2027-02-15.");
    }

    await getDb().transaction(async (tx) => {
      await tx.insert(users).values({
        id: userId, email: `eval-${userId}@twiggy.local`, isEvalUser: true
      });
      await tx.insert(profiles).values({
        userId, address: null, city, diet: normalizeDiet(parsed.data.diet),
        allergens: normalizeAllergens(parsed.data.allergens),
        defaultBudget: parsed.data.budget ?? 500, lat: center.lat, lng: center.lng
      });
      await tx.insert(apiTokens).values({
        userId, tokenHash: hashOpaqueToken(rawToken), label: "evaluation",
        expiresAt
      });
    });
    return NextResponse.json({ token: rawToken });
  } catch (error) {
    console.error("eval token provisioning failed", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: { code: "INTERNAL_ERROR", message: "Could not provision evaluation user." } }, { status: 500 });
  }
}
