import type { SupportedCity } from "../db/dataset-map";

const CITY_CENTRES: Record<SupportedCity, { lat: number; lng: number }> = {
  Bengaluru: { lat: 12.9680, lng: 77.5871 },
  Mumbai: { lat: 19.0590, lng: 72.8782 },
  Delhi: { lat: 28.6225, lng: 77.2146 },
  Hyderabad: { lat: 17.3892, lng: 78.4804 },
  Pune: { lat: 18.5116, lng: 73.8745 },
  Chennai: { lat: 13.0689, lng: 80.2747 }
};

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const radians = (degrees: number) => (degrees * Math.PI) / 180;
  const dLat = radians(lat2 - lat1);
  const dLng = radians(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(radians(lat1)) * Math.cos(radians(lat2)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function getCityCenter(city: string): { lat: number; lng: number } | null {
  return CITY_CENTRES[city as SupportedCity] ?? null;
}

export function calculateEta(prepMinutes: number, distanceKm: number): number {
  const travelMinutes = Math.ceil((distanceKm / 20) * 60);
  return Math.max(1, prepMinutes + travelMinutes);
}
