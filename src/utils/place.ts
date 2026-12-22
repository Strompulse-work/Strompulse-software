// src/utils/place.ts — turns coordinates into the exact place people recognise:
// "Orelope Street, Alimosho, Lagos" (street, area, city/state) instead of just "Lagos, Lagos".
import * as Location from "expo-location";

type Addr = Partial<Location.LocationGeocodedAddress>;

/** Google "plus codes" like "8F3W+2Q" are not a street name. */
const isPlusCode = (s?: string | null) => !!s && /^[23456789CFGHJMPQRVWX]{4,}\+[23456789CFGHJMPQRVWX]{2,}/i.test(s.trim());

export function formatExactPlace(a: Addr | null | undefined): string | null {
  if (!a) return null;
  const streetName = a.street && !isPlusCode(a.street) ? a.street : null;
  const street = streetName ? [a.streetNumber, streetName].filter(Boolean).join(" ") : a.name && !isPlusCode(a.name) ? a.name : null;
  const area = a.district || a.subregion || null;
  const city = a.city || a.region || null;
  const parts: string[] = [];
  [street, area, city].forEach((p) => {
    const v = (p || "").trim();
    if (v && !parts.some((x) => x.toLowerCase() === v.toLowerCase())) parts.push(v);
  });
  return parts.length ? parts.join(", ") : null;
}

/** Exact place for a point, or null if it can't be looked up (no network, no permission…). */
export async function exactPlaceName(lat: number, lng: number, timeoutMs = 4000): Promise<string | null> {
  try {
    const res = await Promise.race([
      Location.reverseGeocodeAsync({ latitude: lat, longitude: lng }),
      new Promise<null>((r) => setTimeout(() => r(null), timeoutMs)),
    ]);
    return formatExactPlace(res?.[0]);
  } catch {
    return null;
  }
}

/** SOS text as shown inside the app: no "Download Strompulse…" line (they already have it) and no map link. */
export const cleanSosText = (text?: string | null) =>
  String(text || "")
    .replace(/\s*Download Strompulse to view more details:?\s*\S*/gi, "")
    .replace(/\s*https?:\/\/\S+/g, "")
    .trim();
