import { describe, it, expect, vi, beforeEach } from "vitest";
import { fakeDb } from "./fakeDb";
import { harareSuggestions, dubaiSuggestions, offer, sampleTask, passenger, placesFixture, staysFixture } from "./fixtures";

let DB = fakeDb();
vi.mock("@/lib/server/push", () => ({ db: () => DB.client }));
// TEST FIXTURES: the map and TripAdvisor lookups.
vi.mock("@/lib/server/places", () => ({ geocodeText: async () => ({ lat: 25.2048, lng: 55.2708, label: "Dubai" }), searchPlaces: async () => placesFixture }));
vi.mock("@/lib/server/tripadvisor", () => ({ tripadvisorFind: async (q: string) => (/Rove/.test(q) ? { id: "ta1", name: "Rove Downtown", rating: 4.5, reviews: 6300, url: "https://www.tripadvisor.com/rove" } : null) }));

// A simulated Duffel at the network level (TEST ONLY), so the real adapter code runs.
const duffel: any = {};
function resetDuffel() {
  Object.assign(duffel, { offers: [offer("off_direct", "812.40"), offer("off_stop", "640.10", { stops: true }), offer("off_flex", "990.00", { refundable: true, duration: "PT6H50M" })],
    priceOverride: null as string | null, orderMode: "ok" as "ok" | "timeout", orders: [] as any[], calls: [] as string[], searchFailures: 0, staysEnabled: false });
}
global.fetch = vi.fn(async (url: any, init: any = {}) => {
  const u = new URL(String(url)); const path = u.pathname; const method = init.method || "GET";
  duffel.calls.push(`${method} ${path}`);
  const json = (b: any, status = 200) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });
  if (path === "/stays/search") return duffel.staysEnabled ? json(staysFixture) : json({ errors: [{ message: "Stays is not enabled" }] }, 403);
  if (path === "/places/suggestions") return json({ data: /harare/i.test(u.searchParams.get("query") || "") ? harareSuggestions : dubaiSuggestions });
  if (path === "/air/offer_requests") { if (duffel.searchFailures-- > 0) return json({ errors: [{ message: "Too many requests" }] }, 429); return json({ data: { id: "orq_1", passengers: [{ id: "pas_1", type: "adult" }] } }); }
  if (path === "/air/offers") return json({ data: duffel.offers, meta: { after: null } });
  if (path.startsWith("/air/offers/")) { const o = duffel.offers.find((x: any) => x.id === path.split("/").pop()); if (!o) return json({ errors: [{ message: "Not found" }] }, 404); return json({ data: duffel.priceOverride ? { ...o, total_amount: duffel.priceOverride } : o }); }
  if (path === "/air/orders" && method === "POST") {
    const body = JSON.parse(init.body).data; const order = { id: `ord_${duffel.orders.length + 1}`, booking_reference: "SEB7QX", owner: { name: "Emirates" }, total_amount: body.payments[0].amount, total_currency: body.payments[0].currency, metadata: body.metadata, slices: [] };
    duffel.orders.push(order);
    if (duffel.orderMode === "timeout") throw Object.assign(new Error("timeout"), { name: "TimeoutError" });
    return json({ data: order });
  }
  if (path === "/air/orders") return json({ data: duffel.orders });
  if (path.startsWith("/air/orders/")) return json({ data: duffel.orders.find((o: any) => o.id === path.split("/").pop()) });
  return json({ errors: [{ message: "unexpected" }] }, 500);
}) as any;

const UID = "11111111-1111-1111-1111-111111111111";
async function start(spec: any = sampleTask) {
  const { createSession } = await import("../server/store");
  const { BookingInput, bookingTitle } = await import("../booking-types");
  const b = BookingInput.parse(spec);
  return (await createSession(UID, "booking", bookingTitle(b), "test", b)).public_session_ref;
}
async function runUntilIdle(ref: string) {
  const { advance } = await import("../server/runner");
  let s: any;
  for (let i = 0; i < 25; i++) {
    s = await advance(UID, ref);
    if (s.result?.retry_after) { const sess = DB.tables.concierge_sessions.find((x: any) => x.public_session_ref === ref); sess.result = { ...sess.result, retry_after: null }; continue; }
    if (!["created", "understanding", "checking_permissions", "preparing", "executing", "reviewing", "approved", "completing", "verifying"].includes(s.state) && !(s.state === "needs_attention" && s.current_step === "reconcile_order")) break;
  }
  return s;
}
const events = () => (DB.tables.concierge_session_events || []).map((e: any) => e.result_summary).join("\n");

beforeEach(() => { DB = fakeDb(); resetDuffel(); process.env.DUFFEL_API_TOKEN = "duffel_test_abc"; });

describe("engine (CLAUDE.md 3, 4, 9)", () => {
  it("allows only legal transitions", async () => {
    const { canTransition } = await import("../engine");
    expect(canTransition("awaiting_selection", "awaiting_approval")).toBe(true);
    expect(canTransition("created", "completed")).toBe(false);
    expect(canTransition("awaiting_approval", "completing")).toBe(false); // can't skip approval
    expect(canTransition("completed", "executing")).toBe(false);
    expect(canTransition("executing", "cancelled")).toBe(true);
  });
  it("classifies risk on the server; unknown actions get the strictest level", async () => {
    const { riskOf, needsApproval } = await import("../engine");
    expect(riskOf("search_flights")).toBe("R0"); expect(riskOf("create_flight_order")).toBe("R3"); expect(riskOf("something_new")).toBe("R3");
    expect(needsApproval(riskOf("create_calendar_event"))).toBe(true);
  });
  it("fingerprints snapshots independently of key order, and detects changes", async () => {
    const { snapshotHash } = await import("../engine");
    expect(snapshotHash({ a: 1, b: { c: 2, d: 3 } })).toBe(snapshotHash({ b: { d: 3, c: 2 }, a: 1 }));
    expect(snapshotHash({ total: "812.40" })).not.toBe(snapshotHash({ total: "812.41" }));
  });
  it("removes secrets and masks personal data before logging", async () => {
    const { sanitize } = await import("../engine");
    const s = sanitize({ api_token: "x", card: "4242", note: "pay with 4242 4242 4242 4242", email: "a@b.c", nested: { password: "p", born_on: "1990-01-01" } });
    expect(JSON.stringify(s)).not.toMatch(/4242|a@b\.c|1990|"p"|"x"/);
  });
});

describe("booking input (5.2, 5.3)", () => {
  it("accepts the exact Harare to Dubai sample task, without GPS", async () => {
    const { BookingInput, bookingTitle } = await import("../booking-types");
    const b = BookingInput.parse(sampleTask);
    expect(b.budget).toBeNull(); expect(b.device_location).toBe(false);
    expect(bookingTitle(b)).toBe("Trip to Dubai: flights from Harare and a stay, 15 Feb 2027 – 22 Feb 2027");
    expect(bookingTitle(BookingInput.parse({ ...sampleTask, kind: "flights", hotel: { enabled: false, rooms: 1 } }))).toBe("Return flight Harare → Dubai, 15 Feb 2027 – 22 Feb 2027");
  });
  it("rejects past dates, broken return trips and impossible hotel dates", async () => {
    const { BookingInput } = await import("../booking-types");
    expect(BookingInput.safeParse({ ...sampleTask, legs: [{ ...sampleTask.legs[0], date: "2020-01-01" }, sampleTask.legs[1]] }).success).toBe(false);
    expect(BookingInput.safeParse({ ...sampleTask, legs: [sampleTask.legs[0], { origin: "Dubai", destination: "Lusaka", date: "2027-02-22" }] }).success).toBe(false);
    expect(BookingInput.safeParse({ ...sampleTask, hotel: { enabled: true, check_in: "2027-02-22", check_out: "2027-02-15", rooms: 1 } }).success).toBe(false);
    expect(BookingInput.safeParse({ ...sampleTask, device_location: true }).success).toBe(false);
    expect(BookingInput.safeParse({ kind: "stays", legs: [], adults: 1, hotel: { enabled: true, check_in: "2027-02-15", check_out: "2027-02-18", rooms: 1 } }).success).toBe(false); // needs a destination
    expect(BookingInput.safeParse({ kind: "flights", legs: [], adults: 1 }).success).toBe(false); // needs a route
  });
});

describe("offers (5.6, 5.7)", () => {
  it("normalises Duffel offers, including layovers across time zones and baggage", async () => {
    const { normalizeDuffel } = await import("../offers");
    const o = normalizeDuffel(offer("off_stop", "640.10", { stops: true }));
    expect(o.slices[0].stops).toBe(1);
    expect(o.slices[0].layovers[0]).toEqual({ airport: "ADD", minutes: 150 });
    expect(o.slices[0].segments[0].baggage).toBe("1 checked, 1 cabin");
    expect(o.conditions.refund).toBe("Refund not allowed");
  });
  it("records what the supplier didn't provide instead of guessing", async () => {
    const { normalizeDuffel } = await import("../offers");
    const raw: any = offer("x", "100"); delete raw.conditions; delete raw.tax_amount; raw.slices[0].segments[0].passengers = [{}];
    const o = normalizeDuffel(raw);
    expect(o.conditions.refund).toBe("Not provided by supplier");
    expect(o.missing).toEqual(expect.arrayContaining(["refund conditions", "tax breakdown", "baggage"]));
  });
  it("labels offers with explained, deterministic choices (best is not simply cheapest)", async () => {
    const { normalizeDuffel, rankOffers } = await import("../offers");
    const list = duffel.offers.map((o: any) => normalizeDuffel(o));
    const a = rankOffers(list), b = rankOffers(list.slice().reverse());
    expect(a.map((r) => r.offer.provider_offer_id)).toEqual(b.map((r) => r.offer.provider_offer_id));
    const by = (l: string) => a.find((r) => r.labels.includes(l))?.offer.provider_offer_id;
    expect(by("Lowest total price")).toBe("off_stop"); expect(by("Shortest journey")).toBe("off_flex"); expect(by("Most flexible fare")).toBe("off_flex");
    expect(a.every((r) => r.labels.length === r.reasons.length)).toBe(true);
    expect(rankOffers(list, { max_stops: 0 }).map((r) => r.offer.provider_offer_id)).not.toContain("off_stop");
  });
  it("picks HRE for Harare and DXB for Dubai, naming DWC as an alternative (never switched silently)", async () => {
    const { chooseAirport } = await import("../duffel");
    expect(chooseAirport("Harare", harareSuggestions)).toMatchObject({ code: "HRE", alternatives: [] });
    expect(chooseAirport("Dubai", dubaiSuggestions)).toMatchObject({ code: "DXB", alternatives: [{ code: "DWC" }] });
  });
});

describe("stays (5.9)", () => {
  const stayTask = { kind: "stays", legs: [], adults: 2, children_ages: [5], cabin: "economy", hotel: { enabled: true, destination: "Dubai", check_in: "2027-02-15", check_out: "2027-02-18", rooms: 1 } };
  it("a stay works without any flight connection, and never calls Duffel flights", async () => {
    delete process.env.DUFFEL_API_TOKEN;
    const s = await runUntilIdle(await start(stayTask));
    expect(s.state).toBe("awaiting_selection");
    expect(DB.tables.flight_offers || []).toHaveLength(0);
    expect(duffel.calls.filter((c: string) => c.includes("/air/"))).toHaveLength(0);
    expect(DB.tables.hotel_results).toHaveLength(2);
  });
  it("shows live availability and prices only when Duffel Stays returns them, ranked first", async () => {
    duffel.staysEnabled = true;
    await runUntilIdle(await start(stayTask));
    const top = DB.tables.hotel_results.find((h: any) => h.rank === 1);
    expect(top.hotel).toMatchObject({ name: "Sebastian Test Hotel", availability_checked: true, total_amount: "735.00", currency: "USD", nights: 3 });
    expect(events()).toMatch(/Duffel Stays returned 1 property with availability/);
  });
  it("puts every guest detail into the Booking.com link (children's ages too)", async () => {
    const { bookingComUrl } = await import("../hotels");
    const u = new URL(bookingComUrl({ destination: "Dubai", check_in: "2027-02-15", check_out: "2027-02-18", adults: 2, children_ages: [5, 9], rooms: 1 }, "Rove Downtown"));
    expect(u.hostname).toBe("www.booking.com");
    expect(Object.fromEntries(["ss", "checkin", "checkout", "group_adults", "group_children", "no_rooms"].map((k) => [k, u.searchParams.get(k)]))).toEqual({ ss: "Rove Downtown, Dubai", checkin: "2027-02-15", checkout: "2027-02-18", group_adults: "2", group_children: "2", no_rooms: "1" });
    expect(u.searchParams.getAll("age")).toEqual(["5", "9"]);
  });
  it("choosing a stay only records it; nothing is booked", async () => {
    const { selectHotel } = await import("../server/booking");
    const { ownedSession } = await import("../server/store");
    const ref = await start(stayTask); await runUntilIdle(ref);
    await selectHotel(await ownedSession(UID, ref), DB.tables.hotel_results[0].id);
    expect(DB.tables.hotel_results.filter((h: any) => h.selected)).toHaveLength(1);
    expect(events()).toMatch(/hasn't booked it or checked its availability/);
    expect(DB.tables.booking_orders || []).toHaveLength(0);
  });
  it("a trip without flight access still finds the stay, and says flights weren't searched", async () => {
    delete process.env.DUFFEL_API_TOKEN;
    const s = await runUntilIdle(await start());
    expect(s.state).toBe("awaiting_selection");
    expect(events()).toMatch(/Flight search isn't connected.*still look for your stay/s);
    expect(DB.tables.hotel_results.length).toBeGreaterThan(0);
  });
});

describe("booking workflow (5.5, 5.11, 5.13, 15.2)", () => {
  it("is honest when Duffel isn't connected: no search, no invented flights", async () => {
    delete process.env.DUFFEL_API_TOKEN;
    const s = await runUntilIdle(await start({ ...sampleTask, kind: "flights", hotel: { enabled: false, rooms: 1 } }));
    expect(s.state).toBe("needs_attention"); expect(duffel.calls).toHaveLength(0);
    expect(events()).toMatch(/isn't connected/);
  });
  it("searches flights and real hotels; without Duffel Stays, hotels are clearly marked unchecked", async () => {
    const s = await runUntilIdle(await start());
    expect(s.state).toBe("awaiting_selection");
    expect(DB.tables.flight_offers).toHaveLength(3);
    expect(events()).toMatch(/Duffel returned 3 offers/);
    expect(events()).toMatch(/Duffel Stays isn't enabled on this Duffel account/);
    expect(events()).toMatch(/Found 2 hotels near Dubai, with TripAdvisor ratings for 1\. Sebastian hasn't checked their availability or prices/);
    const rove = DB.tables.hotel_results.find((h: any) => h.hotel.name === "Rove Downtown").hotel;
    expect(rove).toMatchObject({ availability_checked: false, total_amount: null, tripadvisor: { rating: 4.5, reviews: 6300 } });
    expect(rove.booking_url).toContain("checkin=2027-02-15"); expect(rove.booking_url).toContain("checkout=2027-02-22"); expect(rove.booking_url).toContain("group_adults=1");
    expect(events()).toMatch(/Device location is not used/);
    expect(events()).toMatch(/Also serving Dubai: Al Maktoum International Airport \(DWC\)/);
    expect(duffel.calls.filter((c: string) => c === "POST /air/orders")).toHaveLength(0);
  });
  it("retries a rate-limited search, then succeeds", async () => {
    duffel.searchFailures = 1;
    const s = await runUntilIdle(await start());
    expect(s.state).toBe("awaiting_selection"); expect(events()).toMatch(/attempt 2 of 3/);
  });
  it("reports no results honestly", async () => {
    duffel.offers = [];
    const s = await runUntilIdle(await start({ ...sampleTask, kind: "flights", hotel: { enabled: false, rooms: 1 } }));
    expect(s.state).toBe("research_completed"); expect(events()).toMatch(/No flights were returned.*Nothing was invented/s);
  });
  it("on a trip with no flights, still offers the hotels and says no flights came back", async () => {
    duffel.offers = [];
    const s = await runUntilIdle(await start());
    expect(s.state).toBe("awaiting_selection"); expect(events()).toMatch(/Duffel returned 0 offers/);
  });
  it("asks for passengers only after an offer is chosen, then needs approval; declining orders nothing", async () => {
    const { selectOffer, reject } = await import("../server/booking");
    const { ownedSession } = await import("../server/store");
    const ref = await start(); await runUntilIdle(ref);
    const offerRow = DB.tables.flight_offers.find((r: any) => r.provider_offer_id === "off_direct");
    const r1 = await selectOffer(await ownedSession(UID, ref), offerRow.id);
    expect(r1.checkout).toBe("needs_passengers");
    const r2 = await selectOffer(await ownedSession(UID, ref), offerRow.id, [passenger]);
    expect(r2.checkout).toBe("awaiting_approval");
    const ap = DB.tables.concierge_approvals[0];
    expect(ap).toMatchObject({ risk_level: "R3", amount: 812.4, currency: "USD", status: "pending" });
    await reject(await ownedSession(UID, ref), ap.id, UID);
    expect((await ownedSession(UID, ref)).state).toBe("awaiting_selection");
    expect(duffel.calls.filter((c: string) => c === "POST /air/orders")).toHaveLength(0);
    expect(events()).toMatch(/No order or payment was made/);
  });
  it("approves, re-checks the price, orders once, and confirms only after Duffel returns a reference", async () => {
    const { selectOffer, approve } = await import("../server/booking");
    const { ownedSession } = await import("../server/store");
    const ref = await start(); await runUntilIdle(ref);
    const row = DB.tables.flight_offers.find((r: any) => r.provider_offer_id === "off_direct");
    await selectOffer(await ownedSession(UID, ref), row.id, [passenger]);
    await approve(await ownedSession(UID, ref), DB.tables.concierge_approvals[0].id, UID);
    const s = await runUntilIdle(ref);
    expect(s.state).toBe("completed"); expect(s.service_status).toBe("booking_confirmed");
    expect(duffel.calls.filter((c: string) => c === "POST /air/orders")).toHaveLength(1);
    expect(duffel.orders[0].metadata.sebastian_key).toMatch(/^appr-/);
    expect(DB.tables.booking_orders[0]).toMatchObject({ status: "booking_confirmed", booking_reference: "SEB7QX" });
    expect(events()).toMatch(/Price re-checked just before ordering: unchanged/);
    expect(DB.tables.concierge_artifacts[0].artifact_type).toBe("itinerary");
  });
  it("a price change after approval invalidates it and asks again; nothing is ordered", async () => {
    const { selectOffer, approve } = await import("../server/booking");
    const { ownedSession } = await import("../server/store");
    const ref = await start(); await runUntilIdle(ref);
    const row = DB.tables.flight_offers.find((r: any) => r.provider_offer_id === "off_direct");
    await selectOffer(await ownedSession(UID, ref), row.id, [passenger]);
    await approve(await ownedSession(UID, ref), DB.tables.concierge_approvals[0].id, UID);
    duffel.priceOverride = "845.00";
    const s = await runUntilIdle(ref);
    expect(s.state).toBe("awaiting_approval");
    expect(DB.tables.concierge_approvals.map((a: any) => a.status)).toEqual(["invalidated", "pending"]);
    expect(DB.tables.concierge_approvals[1].amount).toBe(845);
    expect(events()).toMatch(/changed from USD 812\.40 to USD 845\.00/);
    expect(duffel.calls.filter((c: string) => c === "POST /air/orders")).toHaveLength(0);
  });
  it("after an order timeout, looks the order up instead of placing a second one", async () => {
    const { selectOffer, approve } = await import("../server/booking");
    const { ownedSession } = await import("../server/store");
    const ref = await start(); await runUntilIdle(ref);
    const row = DB.tables.flight_offers.find((r: any) => r.provider_offer_id === "off_direct");
    await selectOffer(await ownedSession(UID, ref), row.id, [passenger]);
    await approve(await ownedSession(UID, ref), DB.tables.concierge_approvals[0].id, UID);
    duffel.orderMode = "timeout";
    const s = await runUntilIdle(ref);
    expect(events()).toMatch(/outcome is unknown/);
    expect(events()).toMatch(/Checked with Duffel: the order exists/);
    expect(s.state).toBe("completed");
    expect(duffel.calls.filter((c: string) => c === "POST /air/orders")).toHaveLength(1);
  });
  it("in live mode, refreshes the price but never buys (checkout not set up)", async () => {
    process.env.DUFFEL_API_TOKEN = "duffel_live_abc";
    const { selectOffer } = await import("../server/booking");
    const { ownedSession } = await import("../server/store");
    const ref = await start(); await runUntilIdle(ref);
    const row = DB.tables.flight_offers[0];
    const r = await selectOffer(await ownedSession(UID, ref), row.id, [passenger]);
    expect(r.checkout).toBe("not_configured");
    expect(DB.tables.concierge_approvals || []).toHaveLength(0);
    expect(events()).toMatch(/No order or payment was made/);
  });
  it("stopping prevents any further work", async () => {
    const { control, advance } = await import("../server/runner");
    const ref = await start();
    await control(UID, ref, "stop");
    const before = duffel.calls.length;
    const s = await advance(UID, ref);
    expect(s.state).toBe("cancelled"); expect(duffel.calls.length).toBe(before);
  });
});
