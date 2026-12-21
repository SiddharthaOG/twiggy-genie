import { eq } from "drizzle-orm";
import { getDb } from "../db/client";
import { profiles } from "../db/schema";

export async function loadProfile(userId: string) {
  const [profile] = await getDb().select().from(profiles).where(eq(profiles.userId, userId)).limit(1);
  if (!profile) {
    const error = new Error("User profile is incomplete.");
    Object.assign(error, { code: "PROFILE_REQUIRED" });
    throw error;
  }
  return profile;
}
