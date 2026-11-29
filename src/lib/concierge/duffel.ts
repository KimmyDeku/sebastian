// Duffel adapter (CLAUDE.md 5.4). Server-only: the token never reaches the browser or the AI.
// Docs: https://duffel.com/docs/api/v2/offer-requests , /offers , /orders
const API = "https://api.duffel.com";
export class ProviderError extends Error {
  constructor(msg: string, public code: "not_configured" | "validation" | "rate_limited" | "unavailable" | "not_found" | "offer_unavailable" | "timeout" | "unknown", public status = 0, public retryAfter?: number) { super(msg); }
}
const token = () => process.env.DUFFEL_API_TOKEN || "";
/** Test mode is decided by the token itself (Duffel test tokens start with duffel_test_). */
export const duffelMode = (): "test" | "live" | "not_configured" => (!token() ? "not_configured" : token().startsWith("duffel_test_") ? "test" : "live");

async function call(path: string, init: RequestInit & { timeoutMs?: number } = {}) {
  if (!token()) throw new ProviderError("Duffel isn't connected (DUFFEL_API_TOKEN is missing).", "not_configured");
  let r: Response;
  try {
    r = await fetch(`${API}${path}`, { ...init, signal: AbortSignal.timeout(init.timeoutMs ?? 25000), headers: { Authorization: `Bearer ${token()}`, "Duffel-Version": "v2", Accept: "application/json", "Content-Type": "application/json", ...(init.headers || {}) } });
  } catch (e: any) { throw new ProviderError(e?.name === "TimeoutError" ? "Duffel didn't respond in time." : "Duffel couldn't be reached.", e?.name === "TimeoutError" ? "timeout" : "unavailable"); }
  const j = await r.json().catch(() => ({}));
  if (r.ok) return j;
  const first = j?.errors?.[0];
  const msg = first?.message || `Duffel returned ${r.status}.`;
  if (r.status === 429) throw new ProviderError("Duffel is limiting requests right now.", "rate_limited", 429, Number(r.headers.get("retry-after")) || undefined);
  if (r.status === 404) throw new ProviderError(msg, "not_found", 404);
  if (r.status === 422 && /offer|no longer available|expired|price/i.test(JSON.stringify(j))) throw new ProviderError(msg, "offer_unavailable", 422);
  if (r.status >= 500) throw new ProviderError("Duffel is having problems right now.", "unavailable", r.status);
  throw new ProviderError(msg, "validation", r.status);
}

/** Airports and cities matching what the user typed (validates "Harare" -> HRE, "Dubai" -> DXB and alternatives). */
export async function placeSuggestions(query: string) {
  const j = await call(`/places/suggestions?query=${encodeURIComponent(query)}`, { timeoutMs: 10000 });
  return (j.data || []) as any[];
}
/** Picks the airport to search, and lists the other airports serving the same city (never switched silently). */
export function chooseAirport(input: string, places: any[]): { code: string; name: string; alternatives: { code: string; name: string }[] } | null {
  const q = input.trim().toUpperCase();
  const airports = places.flatMap((p) => (p.type === "airport" ? [p] : (p.airports || [])));
  if (/^[A-Z]{3}$/.test(q)) { const exact = airports.find((a) => a.iata_code === q) || places.find((p) => p.iata_code === q); if (exact) return { code: q, name: exact.name, alternatives: [] }; }
  const city = places.find((p) => p.type === "city") || null;
  const pool = city?.airports?.length ? city.airports : airports;
  if (!pool.length) return null;
  const main = pool.find((a: any) => a.iata_code === city?.iata_code) || pool[0];
  return { code: main.iata_code, name: main.name, alternatives: pool.filter((a: any) => a.iata_code !== main.iata_code).map((a: any) => ({ code: a.iata_code, name: a.name })) };
}

/** Starts a search and returns the request id and Duffel's passenger ids. supplier_timeout bounds the wait. */
export async function createOfferRequest(body: { slices: { origin: string; destination: string; departure_date: string }[]; passengers: ({ type: "adult" } | { age: number })[]; cabin_class: string; max_connections?: number }) {
  const j = await call(`/air/offer_requests?return_offers=false&supplier_timeout=20000`, { method: "POST", body: JSON.stringify({ data: body }), timeoutMs: 28000 });
  return { id: j.data.id as string, passengers: j.data.passengers as any[] };
}
export async function listOffers(offerRequestId: string, max = 100) {
  const out: any[] = []; let after = "";
  while (out.length < max) {
    const j = await call(`/air/offers?offer_request_id=${encodeURIComponent(offerRequestId)}&limit=50&sort=total_amount${after ? `&after=${after}` : ""}`);
    out.push(...(j.data || [])); after = j.meta?.after || "";
    if (!after) break;
  }
  return out.slice(0, max);
}
/** The latest version of one offer (price and availability can change; 5.11). */
export const getOffer = async (id: string) => (await call(`/air/offers/${encodeURIComponent(id)}?return_available_services=false`)).data;

/** Creates an order. Sebastian's key goes in metadata, so an uncertain outcome can be looked up, not retried blindly. */
export async function createOrder(input: { offerId: string; passengers: any[]; amount: string; currency: string; key: string }) {
  const j = await call(`/air/orders`, { method: "POST", timeoutMs: 45000, body: JSON.stringify({ data: { type: "instant", selected_offers: [input.offerId], passengers: input.passengers, payments: [{ type: "balance", amount: input.amount, currency: input.currency }], metadata: { sebastian_key: input.key } } }) });
  return j.data;
}
export const getOrder = async (id: string) => (await call(`/air/orders/${encodeURIComponent(id)}`)).data;
/** Finds an order Sebastian may already have created (after a timeout), by its metadata key. */
export async function findOrderByKey(key: string) {
  const j = await call(`/air/orders?limit=50`);
  return (j.data || []).find((o: any) => o.metadata?.sebastian_key === key) || null;
}
