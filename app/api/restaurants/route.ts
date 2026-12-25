import { NextResponse } from "next/server";
import { getSessionUser } from "@/src/server/auth/session";
import { searchRestaurants } from "@/src/server/domain/search";
import { DomainError } from "@/src/server/domain/policy";

export const runtime = "nodejs";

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
    const query = url.searchParams.get("q") ?? undefined;
    const cuisine = url.searchParams.get("cuisine") ?? undefined;
    const vegOnly = url.searchParams.get("veg_only") === "true";
    const openNowParam = url.searchParams.get("open_now");
    const openNow = openNowParam === "false" ? false : true;
    const maxPriceRaw = url.searchParams.get("max_price");
    const maxDishPrice = maxPriceRaw ? Number(maxPriceRaw) : undefined;
    const spiceRaw = url.searchParams.get("spice");
    const spicePreference = spiceRaw === "spicy" || spiceRaw === "mild" ? spiceRaw : undefined;
    const limitRaw = url.searchParams.get("limit");
    const limit = limitRaw ? Number(limitRaw) : 20;

    const result = await searchRestaurants(user.id, {
      query,
      cuisine,
      veg_only: vegOnly,
      max_dish_price: Number.isFinite(maxDishPrice) ? maxDishPrice : undefined,
      spice_preference: spicePreference,
      open_now: openNow,
      limit: Number.isFinite(limit) ? limit : 20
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
