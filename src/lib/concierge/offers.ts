// Flight offers: normalisation (5.6), ranking (5.7) and material-change detection (4.3). Pure.
export type Segment = { carrier: string; carrier_code: string | null; operating_carrier: string | null; flight_number: string | null; origin: string; origin_name: string | null; origin_tz: string | null; destination: string; destination_name: string | null; destination_tz: string | null; departing_at: string; arriving_at: string; duration_minutes: number | null; baggage: string | null };
export type Slice = { origin: string; destination: string; duration_minutes: number | null; stops: number; layovers: { airport: string; minutes: number | null }[]; segments: Segment[] };
export type Offer = {
  provider: "duffel"; provider_offer_id: string; retrieved_at: string; expires_at: string | null;
  total_amount: string; currency: string; base_amount: string | null; tax_amount: string | null;
  owner: string; passengers: { id: string; type: string | null; age?: number | null }[]; cabin: string | null; slices: Slice[];
  conditions: { refund: string; change: string };
  payment: { requires_instant_payment: boolean | null; price_guarantee_expires_at: string | null };
  missing: string[];
};

/** A local wall-clock time ("2027-02-15T10:30:00") in an IANA time zone, as a UTC timestamp (handles DST). */
export function localToUtc(local: string, tz: string | null): number {
  const guess = Date.parse(`${local.slice(0, 19)}Z`);
  if (isNaN(guess) || !tz) return NaN;
  const offset = (t: number) => {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(new Date(t)).map((x) => [x.type, x.value]));
    return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - t;
  };
  const first = guess - offset(guess);
  return guess - offset(first);
}

/** ISO 8601 duration (PT14H5M, P1DT2H) to minutes. */
export function minutes(iso?: string | null): number | null {
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?$/.exec(String(iso || ""));
  if (!m) return null;
  return Number(m[1] || 0) * 1440 + Number(m[2] || 0) * 60 + Number(m[3] || 0);
}
const cond = (c: any, what: string) => {
  if (!c) return "Not provided by supplier";
  if (c.allowed === false) return `${what} not allowed`;
  if (c.allowed === true) return c.penalty_amount && Number(c.penalty_amount) > 0 ? `${what} allowed with a ${c.penalty_currency} ${c.penalty_amount} fee` : `${what} allowed without a fee`;
  return "Not provided by supplier";
};

/** Duffel offer -> Sebastian's offer. Anything the supplier doesn't send is recorded as missing, never guessed. */
export function normalizeDuffel(o: any, retrievedAt = new Date().toISOString()): Offer {
  const missing: string[] = [];
  const slices: Slice[] = (o.slices || []).map((s: any) => {
    const segs: Segment[] = (s.segments || []).map((g: any) => {
      const bags = (g.passengers?.[0]?.baggages || []).filter((b: any) => b.quantity > 0).map((b: any) => `${b.quantity} ${b.type === "checked" ? "checked" : "cabin"}`);
      return {
        carrier: g.marketing_carrier?.name || g.operating_carrier?.name || "Unknown airline", carrier_code: g.marketing_carrier?.iata_code || null,
        operating_carrier: g.operating_carrier?.name && g.operating_carrier?.name !== g.marketing_carrier?.name ? g.operating_carrier.name : null,
        flight_number: g.marketing_carrier_flight_number ? `${g.marketing_carrier?.iata_code || ""}${g.marketing_carrier_flight_number}` : null,
        origin: g.origin?.iata_code, origin_name: g.origin?.name || null, origin_tz: g.origin?.time_zone || null,
        destination: g.destination?.iata_code, destination_name: g.destination?.name || null, destination_tz: g.destination?.time_zone || null,
        departing_at: g.departing_at, arriving_at: g.arriving_at, duration_minutes: minutes(g.duration), baggage: g.passengers?.[0]?.baggages ? (bags.length ? bags.join(", ") : "No bags included") : null,
      };
    });
    const layovers = segs.slice(1).map((g, i) => {
      const prev = segs[i];
      // Layover = next departure minus previous arrival, each converted from local time with its airport's time zone.
      const a = localToUtc(prev.arriving_at, prev.destination_tz), b = localToUtc(g.departing_at, g.origin_tz);
      return { airport: g.origin, minutes: isNaN(a) || isNaN(b) ? null : Math.round((b - a) / 60000) };
    });
    return { origin: s.origin?.iata_code, destination: s.destination?.iata_code, duration_minutes: minutes(s.duration), stops: Math.max(0, segs.length - 1), layovers, segments: segs };
  });
  if (slices.some((s) => s.segments.some((g) => g.baggage === null))) missing.push("baggage");
  if (!o.conditions?.refund_before_departure) missing.push("refund conditions");
  if (!o.conditions?.change_before_departure) missing.push("change conditions");
  if (o.tax_amount == null) missing.push("tax breakdown");
  return {
    provider: "duffel", provider_offer_id: o.id, retrieved_at: retrievedAt, expires_at: o.expires_at || null,
    total_amount: String(o.total_amount), currency: o.total_currency, base_amount: o.base_amount ?? null, tax_amount: o.tax_amount ?? null,
    owner: o.owner?.name || "Unknown airline", passengers: (o.passengers || []).map((p: any) => ({ id: p.id, type: p.type ?? null, age: p.age ?? null })),
    cabin: o.slices?.[0]?.segments?.[0]?.passengers?.[0]?.cabin_class_marketing_name || o.cabin_class || null, slices,
    conditions: { refund: cond(o.conditions?.refund_before_departure, "Refund"), change: cond(o.conditions?.change_before_departure, "Changes") },
    payment: { requires_instant_payment: o.payment_requirements?.requires_instant_payment ?? null, price_guarantee_expires_at: o.payment_requirements?.price_guarantee_expires_at ?? null },
    missing,
  };
}

const totalMinutes = (o: Offer) => o.slices.reduce((n, s) => n + (s.duration_minutes ?? 99999), 0);
const totalStops = (o: Offer) => o.slices.reduce((n, s) => n + s.stops, 0);
export type Ranked = { offer: Offer; labels: string[]; reasons: string[]; rank: number };

/**
 * Ranks offers with clear, explained labels (5.7). "Best overall value" balances price (60%), journey time
 * (30%) and stops (10%); ties break by offer id so the order is always the same. Offers in another currency
 * than the cheapest aren't compared on price.
 */
export function rankOffers(offers: Offer[], prefs: { max_stops?: number | null; preferred_airlines?: string[] } = {}): Ranked[] {
  let list = offers.filter((o) => prefs.max_stops == null || o.slices.every((s) => s.stops <= prefs.max_stops!));
  if (!list.length) return [];
  const cur = list.slice().sort((a, b) => Number(a.total_amount) - Number(b.total_amount))[0].currency;
  const same = list.filter((o) => o.currency === cur);
  const pr = same.map((o) => Number(o.total_amount)), du = list.map(totalMinutes), st = list.map(totalStops);
  const norm = (v: number, arr: number[]) => { const lo = Math.min(...arr), hi = Math.max(...arr); return hi === lo ? 0 : (v - lo) / (hi - lo); };
  const score = (o: Offer) => (o.currency === cur ? norm(Number(o.total_amount), pr) : 1) * 0.6 + norm(totalMinutes(o), du) * 0.3 + norm(totalStops(o), st) * 0.1
    - ((prefs.preferred_airlines || []).some((a) => o.owner.toLowerCase().includes(a.toLowerCase())) ? 0.05 : 0);
  const byScore = list.slice().sort((a, b) => score(a) - score(b) || a.provider_offer_id.localeCompare(b.provider_offer_id));
  const lowest = same.slice().sort((a, b) => Number(a.total_amount) - Number(b.total_amount) || a.provider_offer_id.localeCompare(b.provider_offer_id))[0];
  const shortest = list.slice().sort((a, b) => totalMinutes(a) - totalMinutes(b) || a.provider_offer_id.localeCompare(b.provider_offer_id))[0];
  const fewest = list.slice().sort((a, b) => totalStops(a) - totalStops(b) || Number(a.total_amount) - Number(b.total_amount) || a.provider_offer_id.localeCompare(b.provider_offer_id))[0];
  const flexible = list.filter((o) => /^Refund allowed/.test(o.conditions.refund)).sort((a, b) => Number(a.total_amount) - Number(b.total_amount))[0];
  const h = (m: number) => `${Math.floor(m / 60)}h ${m % 60}m`;
  return byScore.map((offer, i) => {
    const labels: string[] = [], reasons: string[] = [];
    if (i === 0) { labels.push("Best overall value"); reasons.push("Best balance of price, journey time and stops among these offers."); }
    if (offer === lowest) { labels.push("Lowest total price"); reasons.push(`Lowest total: ${offer.currency} ${offer.total_amount}.`); }
    if (offer === shortest) { labels.push("Shortest journey"); reasons.push(`Shortest total travel time: ${h(totalMinutes(offer))}.`); }
    if (offer === fewest) { labels.push("Fewest stops"); reasons.push(`${totalStops(offer) === 0 ? "Non-stop" : `${totalStops(offer)} stop${totalStops(offer) > 1 ? "s" : ""} in total`}.`); }
    if (offer === flexible) { labels.push("Most flexible fare"); reasons.push(`The supplier states: ${offer.conditions.refund}.`); }
    return { offer, labels, reasons, rank: i + 1 };
  });
}

/** What makes two versions of an offer materially different (4.3): price, currency, flights or times. */
export function materialKey(o: Offer) {
  return { total: Number(o.total_amount).toFixed(2), currency: o.currency, passengers: o.passengers.length,
    flights: o.slices.map((s) => s.segments.map((g) => `${g.flight_number || g.carrier}|${g.origin}|${g.destination}|${g.departing_at}|${g.arriving_at}`)), refund: o.conditions.refund, change: o.conditions.change };
}
export function materialChanges(before: Offer, after: Offer): string[] {
  const a = materialKey(before), b = materialKey(after), out: string[] = [];
  if (a.total !== b.total || a.currency !== b.currency) out.push(`The total price changed from ${before.currency} ${a.total} to ${after.currency} ${b.total}.`);
  if (JSON.stringify(a.flights) !== JSON.stringify(b.flights)) out.push("The flights or times changed.");
  if (a.refund !== b.refund || a.change !== b.change) out.push("The fare conditions changed.");
  if (a.passengers !== b.passengers) out.push("The number of passengers changed.");
  return out;
}
