import { NextResponse } from "next/server";
import { getSessionUser } from "@/src/server/auth/session";
import { getRestaurantMenu } from "@/src/server/domain/search";
import { DomainError } from "@/src/server/domain/policy";

export const runtime = "nodejs";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json(
        { error: { code: "UNAUTHORIZED", message: "Sign in to view this menu." } },
        { status: 401 }
      );
    }

    const { id } = await context.params;
    const result = await getRestaurantMenu(user.id, id);
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof DomainError) {
      const status =
        error.code === "RESTAURANT_NOT_FOUND"
          ? 404
          : error.code === "NOT_SERVICEABLE"
            ? 403
            : 400;
      return NextResponse.json(
        { error: { code: error.code, message: error.message } },
        { status }
      );
    }
    console.error("Restaurant menu GET failed:", error instanceof Error ? error.message : "Unknown error");
    return NextResponse.json(
      { error: { code: "MENU_FAILED", message: "Could not load the menu. Please retry." } },
      { status: 500 }
    );
  }
}
