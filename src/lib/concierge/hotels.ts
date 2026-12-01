// Hotels (CLAUDE.md 5.9): live availability only from an authorised supplier (Duffel Stays, when enabled);
// otherwise real listings (Google Maps / OpenStreetMap + TripAdvisor ratings) clearly marked "availability not
// checked", with a pre-filled Booking.com results link where Booking.com itself shows live availability.
// No scraping, and no invented prices.
import { ProviderError, duffelMode } from "./duffel";

export type Hotel = {
  source: "duffel_stays" | "listing"; provider_ref: string; name: string; address: string | null; lat: number | null; lng: number | null;
  photo: string | null; stars: number | null;
  rating: { value: number; count: number | null; source: string } | null; tripadvisor: { rating: number | null; reviews: number | null; url: string | null } | null;
  availability_checked: boolean; total_amount: string | null; currency: string | null; nights: number;
  booking_url: string; maps_url: string | null; distance_km: number | null;
};
export type StayQuery = { destination: string; check_in: string; check_out: string; adults: number; children_ages: number[]; rooms: number };

export const nights = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86400000);

/** Booking.com's own search results page, pre-filled. Booking.com shows the live availability and prices. */
export function bookingComUrl(q: StayQuery, hotelName?: string) {
  const p = new URLSearchParams({ ss: hotelName ? `${hotelName}, ${q.destination}` : q.destination, checkin: q.check_in, checkout: q.check_out, group_adults: String(q.adults), no_rooms: String(q.rooms), group_children: String(q.children_ages.length) });
  q.children_ages.forEach((a) => p.append("age", String(a)));
  return `https://www.booking.com/searchresults.html?${p}`;
}
const km = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => {
  const R = 6371, r = (x: number) => (x * Math.PI) / 180, dLa = r(b.lat - a.lat), dLo = r(b.lng - a.lng);
  return Math.round(2 * R * Math.asin(Math.sqrt(Math.sin(dLa / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLo / 2) ** 2)) * 10) / 10;
};

/** Duffel Stays search (live availability and total prices). Requires Stays to be enabled on the Duffel account. */
export async function duffelStays(q: StayQuery, at: { lat: number; lng: number }): Promise<Hotel[]> {
  if (duffelMode() === "not_configured") throw new ProviderError("Duffel isn't connected.", "not_configured");
  let r: Response;
  try {
    r = await fetch("https://api.duffel.com/stays/search", {
      method: "POST", signal: AbortSignal.timeout(25000),
      headers: { Authorization: `Bearer ${process.env.DUFFEL_API_TOKEN}`, "Duffel-Version": "v2", "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ data: { rooms: q.rooms, check_in_date: q.check_in, check_out_date: q.check_out, guests: [...Array.from({ length: q.adults }, () => ({ type: "adult" })), ...q.children_ages.map((age) => ({ type: "child", age }))], location: { radius: 10, geographic_coordinates: { latitude: at.lat, longitude: at.lng } } } }),
    });
  } catch (e: any) { throw new ProviderError("Duffel Stays didn't respond.", e?.name === "TimeoutError" ? "timeout" : "unavailable"); }
  const j: any = await r.json().catch(() => ({}));
  if (r.status === 401 || r.status === 403 || r.status === 404) throw new ProviderError("Duffel Stays isn't enabled on this Duffel account.", "not_configured", r.status);
  if (r.status === 429) throw new ProviderError("Duffel is limiting requests right now.", "rate_limited", 429);
  if (!r.ok) throw new ProviderError(j?.errors?.[0]?.message || `Duffel Stays returned ${r.status}.`, r.status >= 500 ? "unavailable" : "validation", r.status);
  const n = nights(q.check_in, q.check_out);
  return (j.data?.results || []).map((x: any) => {
    const a = x.accommodation || {}; const loc = a.location?.geographic_coordinates;
    return {
      source: "duffel_stays", provider_ref: x.id, name: a.name || "Unnamed property", address: [a.location?.address?.line_one, a.location?.address?.city_name].filter(Boolean).join(", ") || null,
      lat: loc?.latitude ?? null, lng: loc?.longitude ?? null, photo: a.photos?.[0]?.url || null, stars: a.rating ?? null,
      rating: a.review_score != null ? { value: a.review_score, count: a.review_count ?? null, source: "Duffel Stays" } : null, tripadvisor: null,
      availability_checked: true, total_amount: x.cheapest_rate_total_amount ?? null, currency: x.cheapest_rate_currency ?? null, nights: n,
      booking_url: bookingComUrl(q, a.name), maps_url: loc ? `https://www.google.com/maps/search/?api=1&query=${loc.latitude},${loc.longitude}` : null,
      distance_km: loc ? km(at, { lat: loc.latitude, lng: loc.longitude }) : null,
    } as Hotel;
  });
}

/** Real hotels near the destination (Google Maps or OpenStreetMap), with TripAdvisor ratings where found. */
export async function hotelListings(q: StayQuery, at: { lat: number; lng: number } | null, deps: { search: (o: any) => Promise<{ results: any[]; provider?: string; center?: { lat: number; lng: number } }>; tripadvisor?: (name: string) => Promise<any | null> }): Promise<Hotel[]> {
  const found = await deps.search({ category: "hotel", text: `hotels in ${q.destination}`, where: q.destination, ...(at ? { lat: at.lat, lng: at.lng } : {}) });
  const places = (found?.results || []).map((p: any) => ({ ...p, provider: p.provider || found.provider }));
  at = at || found?.center || null; // the map service's own centre for the destination, if we had none
  const n = nights(q.check_in, q.check_out);
  const list = (places || []).filter((p: any) => p?.name).slice(0, 10);
  const ta = deps.tripadvisor ? await Promise.all(list.slice(0, 6).map((p: any) => Promise.race([deps.tripadvisor!(`${p.name} ${q.destination}`), new Promise((r) => setTimeout(() => r(null), 6000))]).catch(() => null))) : [];
  return list.map((p: any, i: number) => ({
    source: "listing", provider_ref: String(p.id), name: p.name, address: p.address || null, lat: p.lat ?? null, lng: p.lng ?? null, photo: p.photo || null, stars: null,
    rating: p.rating != null ? { value: p.rating, count: p.ratingCount ?? null, source: p.provider || "Google Maps" } : null,
    tripadvisor: ta[i] ? { rating: (ta[i] as any).rating ?? null, reviews: (ta[i] as any).reviews ?? null, url: (ta[i] as any).url ?? null } : null,
    availability_checked: false, total_amount: null, currency: null, nights: n,
    booking_url: bookingComUrl(q, p.name), maps_url: p.mapsUrl || null, distance_km: at && p.lat != null ? km(at, { lat: p.lat, lng: p.lng }) : null,
  }));
}

/** Closest first, then better rated; live (availability-checked) results always before listings. */
export function rankHotels(h: Hotel[]) {
  return h.slice().sort((a, b) => Number(b.availability_checked) - Number(a.availability_checked) || (a.distance_km ?? 999) - (b.distance_km ?? 999) || (b.rating?.value ?? 0) - (a.rating?.value ?? 0) || a.name.localeCompare(b.name));
}
