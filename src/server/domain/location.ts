import { avg, eq } from "drizzle-orm";
import { getDb } from "../db/client";
import { restaurants } from "../db/schema";

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const radians = (degrees: number) => (degrees * Math.PI) / 180;
  const dLat = radians(lat2 - lat1);
  const dLng = radians(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(radians(lat1)) * Math.cos(radians(lat2)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export async function getCityCenter(city: string): Promise<{ lat: number; lng: number } | null> {
  const [row] = await getDb().select({
    lat: avg(restaurants.lat), lng: avg(restaurants.lng)
  }).from(restaurants).where(eq(restaurants.city, city));
  if (row?.lat === null || row?.lat === undefined || row.lng === null || row.lng === undefined) return null;
  return { lat: Number(row.lat), lng: Number(row.lng) };
}

export function calculateEta(prepMinutes: number, distanceKm: number): number {
  const travelMinutes = Math.ceil((distanceKm / 20) * 60);
  return Math.max(1, prepMinutes + travelMinutes);
}
