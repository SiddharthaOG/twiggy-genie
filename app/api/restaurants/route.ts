import { NextResponse } from "next/server";
import { getSessionUser } from "@/src/server/auth/session";
import { searchRestaurants } from "@/src/server/domain/search";
import { DomainError } from "@/src/server/domain/policy";

export const runtime = "nodejs";

const MAX_QUERY_LENGTH = 120;
const MAX_CUISINE_LENGTH = 80;
const MIN_LIMIT = 1;
const MAX_LIMIT = 25;

function validationError(message: string) {
  return NextResponse.json(
    { error: { code: "VALIDATION_ERROR", message } },
    { status: 400 }
  );
}

function parseBooleanParam(raw: string | null, name: string, fallback: boolean): { ok: true; value: boolean } | { ok: false; response: NextResponse } {
  if (raw === null) return { ok: true, value: fallback };
  if (raw === "true") return { ok: true, value: true };
  if (raw === "false") return { ok: true, value: false };
  return { ok: false, response: validationError(`Invalid ${name} parameter. Expected "true" or "false".`) };
}

export async function GET(request: Request) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json(
        { error: { code: "UNAUTHORIZED", message: "Sign in to browse restaurants." } },
        { status: 401 }
      );
    }

    const url = new URL(request.url);
    const queryRaw = url.searchParams.get("q");
    if (queryRaw !== null && queryRaw.length > MAX_QUERY_LENGTH) {
      return validationError(`Search query must be ${MAX_QUERY_LENGTH} characters or fewer.`);
    }
    const query = queryRaw?.trim() ? queryRaw.trim() : undefined;

    const cuisineRaw = url.searchParams.get("cuisine");
    if (cuisineRaw !== null && cuisineRaw.length > MAX_CUISINE_LENGTH) {
      return validationError(`Cuisine filter must be ${MAX_CUISINE_LENGTH} characters or fewer.`);
    }
    const cuisine = cuisineRaw?.trim() ? cuisineRaw.trim() : undefined;

    const vegOnlyParsed = parseBooleanParam(url.searchParams.get("veg_only"), "veg_only", false);
    if (!vegOnlyParsed.ok) return vegOnlyParsed.response;

    const openNowParsed = parseBooleanParam(url.searchParams.get("open_now"), "open_now", true);
    if (!openNowParsed.ok) return openNowParsed.response;

    const maxPriceRaw = url.searchParams.get("max_price");
    let maxDishPrice: number | undefined;
    if (maxPriceRaw !== null) {
      const parsed = Number(maxPriceRaw);
      if (maxPriceRaw.trim() === "" || !Number.isFinite(parsed) || parsed <= 0) {
        return validationError("max_price must be a positive number.");
      }
      maxDishPrice = parsed;
    }

    const spiceRaw = url.searchParams.get("spice");
    let spicePreference: "spicy" | "mild" | undefined;
    if (spiceRaw !== null) {
      if (spiceRaw !== "spicy" && spiceRaw !== "mild") {
        return validationError('Invalid spice parameter. Expected "spicy" or "mild".');
      }
      spicePreference = spiceRaw;
    }

    const limitRaw = url.searchParams.get("limit");
    let limit = 20;
    if (limitRaw !== null) {
      const parsed = Number(limitRaw);
      if (limitRaw.trim() === "" || !Number.isInteger(parsed) || parsed < MIN_LIMIT || parsed > MAX_LIMIT) {
        return validationError(`limit must be an integer between ${MIN_LIMIT} and ${MAX_LIMIT}.`);
      }
      limit = parsed;
    }

    const result = await searchRestaurants(user.id, {
      query,
      cuisine,
      veg_only: vegOnlyParsed.value,
      max_dish_price: maxDishPrice,
      spice_preference: spicePreference,
      open_now: openNowParsed.value,
      limit
    });

    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof DomainError) {
      return NextResponse.json(
        { error: { code: error.code, message: error.message } },
        { status: error.code === "NOT_SERVICEABLE" ? 403 : 400 }
      );
    }
    console.error("Restaurants GET failed:", error instanceof Error ? error.message : "Unknown error");
    return NextResponse.json(
      { error: { code: "SEARCH_FAILED", message: "Could not load restaurants. Please retry." } },
      { status: 500 }
    );
  }
}
