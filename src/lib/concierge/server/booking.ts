// The Booking workflow (CLAUDE.md 5.5, 5.11, 5.13): one bounded step per call, persisted between steps.
import { db } from "@/lib/server/push";
import * as D from "../duffel";
import { normalizeDuffel, rankOffers, materialChanges, type Offer } from "../offers";
import { PassengerInput, type BookingSpec } from "../booking-types";
import { duffelStays, hotelListings, rankHotels, type Hotel } from "../hotels";
import { searchPlaces, geocodeText } from "@/lib/server/places";
import { tripadvisorFind } from "@/lib/server/tripadvisor";
import { addEvent, transition, patchSession, requestApproval, approvalFor, decide, snapshotIntact, ConciergeError } from "./store";

const c = () => db();
const now = () => new Date().toISOString();
const PROVIDER = "Duffel";
const money = (o: Offer) => `${o.currency} ${Number(o.total_amount).toFixed(2)}`;

/** Runs the next step of a booking session. Each step is short and saves its result before returning. */
export async function bookingStep(s: any): Promise<any> {
  const spec: BookingSpec = s.task_spec;
  switch (s.state) {
    case "created": {
      await addEvent(s, { event_type: "instruction", actor_type: "user", result_status: "completed", result_summary: s.task_summary });
      return transition(s, "understanding", { current_step: "understand" });
    }
    case "understanding": {
      await addEvent(s, { event_type: "intent", actor_type: "agent", step_id: "understand", result_status: "completed", intent_summary: "Understand the request",
        result_summary: `${spec.adults} adult${spec.adults > 1 ? "s" : ""}${spec.children_ages.length ? ` and ${spec.children_ages.length} child${spec.children_ages.length > 1 ? "ren" : ""}` : ""}, ${spec.cabin.replace("_", " ")}, ${spec.budget ? `budget ${spec.budget.currency} ${spec.budget.amount}` : "no fixed budget (no price ceiling applied)"}. Device location is not used: you typed the places.` });
      return transition(s, "checking_permissions", { current_step: "check_providers" });
    }
    case "checking_permissions": {
      const mode = D.duffelMode();
      if (spec.kind === "stays") {
        await addEvent(s, { event_type: "action", actor_type: "system", result_status: "completed", result_summary: "This is a stay only: no flights will be searched." });
        return transition(s, "preparing", { current_step: "hotel_search", execution_mode: "provider_api" });
      }
      if (mode === "not_configured" && spec.kind === "trip") {
        await addEvent(s, { event_type: "outcome", actor_type: "system", provider_name: PROVIDER, result_status: "skipped", result_summary: "Flight search isn't connected (no Duffel token), so no flights will be searched. I'll still look for your stay." });
        return transition(s, "preparing", { current_step: "hotel_search", result: { ...s.result, skip_flights: true } });
      }
      if (mode === "not_configured") {
        await addEvent(s, { event_type: "error", actor_type: "system", provider_name: PROVIDER, result_status: "failed", result_summary: "Flight search isn't connected: no Duffel API token is set up, so no flights were searched." });
        return transition(s, "needs_attention", { last_error_code: "not_configured", last_error_message: "Flight search isn't connected yet (Duffel)." });
      }
      await addEvent(s, { event_type: "action", actor_type: "system", provider_name: PROVIDER, result_status: "completed", result_summary: mode === "test" ? "Duffel is connected in test mode: results are Duffel's test inventory, not real flights." : "Duffel is connected (live)." , metadata: { mode } });
      return transition(s, "preparing", { current_step: "resolve_airports", execution_mode: "provider_api" });
    }
    case "preparing": {
      if (s.current_step === "hotel_search") return transition(s, "executing", { current_step: "hotel_search" });
      const names = Array.from(new Set(spec.legs.flatMap((l) => [l.origin, l.destination])));
      const resolved: Record<string, any> = {};
      for (const n of names) {
        const pick = D.chooseAirport(n, await D.placeSuggestions(n));
        if (!pick) {
          await addEvent(s, { event_type: "outcome", actor_type: "provider", provider_name: PROVIDER, result_status: "needs_user_action", result_summary: `I couldn't find an airport for "${n}". Please check the spelling or enter an airport code.` });
          return transition(s, "awaiting_clarification", { last_error_code: "unknown_place", last_error_message: `No airport found for "${n}".` });
        }
        resolved[n] = pick;
        await addEvent(s, { event_type: "outcome", actor_type: "provider", provider_name: PROVIDER, action_type: "resolve_places", result_status: "completed",
          result_summary: `${n}: searching ${pick.name} (${pick.code}).${pick.alternatives.length ? ` Also serving ${n}: ${pick.alternatives.map((a) => `${a.name} (${a.code})`).join(", ")}, not searched unless you ask.` : ""}` });
      }
      return transition(s, "executing", { current_step: "flight_search", result: { ...s.result, airports: resolved } });
    }
    case "executing": {
      if (s.current_step === "flight_search") return flightSearch(s, spec);
      if (s.current_step === "hotel_search" && spec.hotel.enabled) return hotelSearch(s, spec);
      return transition(s, "reviewing", { current_step: "review" });
    }
    case "reviewing": {
      const [{ count: flights }, { count: hotels }] = await Promise.all([
        c().from("flight_offers").select("id", { count: "exact", head: true }).eq("session_id", s.id),
        c().from("hotel_results").select("id", { count: "exact", head: true }).eq("session_id", s.id),
      ]);
      if (!flights && !hotels) {
        await addEvent(s, { event_type: "outcome", actor_type: "system", result_status: "completed", result_summary: spec.kind === "stays" ? "No hotels were found for this destination. Nothing was invented. Try a nearby area or a larger city." : "No flights were returned for these dates and filters. Nothing was invented. You could allow more stops, try nearby dates, or try another airport." });
        return transition(s, "research_completed", { service_status: "research_completed" });
      }
      const parts = [flights ? `${flights} flight offer${flights > 1 ? "s" : ""}` : "", hotels ? `${hotels} hotel${hotels > 1 ? "s" : ""}` : ""].filter(Boolean).join(" and ");
      await addEvent(s, { event_type: "outcome", actor_type: "agent", step_id: "review", result_status: "completed", result_summary: `Ready to compare: ${parts}. Choose what suits you, or finish without booking.` });
      return transition(s, "awaiting_selection", { service_status: "awaiting_user_selection" });
    }
    case "approved": return refreshBeforeOrder(s);
    case "completing": return createOrder(s);
    case "needs_attention": return s.current_step === "reconcile_order" ? reconcile(s) : s;
    case "verifying": return verifyOrder(s);
    default: return s;
  }
}

async function flightSearch(s: any, spec: BookingSpec) {
  const air = s.result?.airports || {};
  const { data: search } = await c().from("flight_searches").insert({ session_id: s.id, user_id: s.user_id, provider: "duffel", status: "running" }).select("*").single();
  await addEvent(s, { event_type: "action", actor_type: "worker", provider_name: PROVIDER, action_type: "search_flights", risk_level: "R0", result_status: "running", result_summary: `Searching Duffel: ${spec.legs.map((l) => `${air[l.origin]?.code}→${air[l.destination]?.code} on ${l.date}`).join(", ")}.` });
  try {
    const req = await D.createOfferRequest({
      slices: spec.legs.map((l) => ({ origin: air[l.origin].code, destination: air[l.destination].code, departure_date: l.date })),
      passengers: [...Array.from({ length: spec.adults }, () => ({ type: "adult" as const })), ...spec.children_ages.map((age) => ({ age }))],
      cabin_class: spec.cabin, ...(spec.max_stops != null ? { max_connections: spec.max_stops } : {}),
    });
    const raw = await D.listOffers(req.id, 100);
    const at = now();
    const ranked = rankOffers(raw.map((o) => normalizeDuffel(o, at)), { max_stops: spec.max_stops, preferred_airlines: spec.preferred_airlines });
    if (ranked.length) await c().from("flight_offers").upsert(ranked.map((r) => ({ session_id: s.id, user_id: s.user_id, search_id: search.id, provider: "duffel", provider_offer_id: r.offer.provider_offer_id, offer: { ...r.offer, reasons: r.reasons }, total_amount: Number(r.offer.total_amount), currency: r.offer.currency, retrieved_at: at, expires_at: r.offer.expires_at, labels: r.labels, rank: r.rank })), { onConflict: "session_id,provider,provider_offer_id" });
    await c().from("flight_searches").update({ status: "completed", provider_request_id: req.id, offers_count: raw.length, completed_at: at }).eq("id", search.id);
    await addEvent(s, { event_type: "outcome", actor_type: "provider", provider_name: PROVIDER, action_type: "search_flights", result_status: "completed", result_summary: `Duffel returned ${raw.length} offer${raw.length === 1 ? "" : "s"}${raw.length !== ranked.length ? `; ${raw.length - ranked.length} didn't match your stop limit` : ""}.`, metadata: { offer_request_id: req.id } });
    return spec.hotel.enabled ? patchSession(s, { current_step: "hotel_search" }) : transition(s, "reviewing", { current_step: "review" });
  } catch (e: any) {
    await c().from("flight_searches").update({ status: "failed", error_code: e?.code || "unknown", completed_at: now() }).eq("id", search.id);
    const tries = (s.result?.flight_retries || 0) + 1;
    if (["rate_limited", "unavailable", "timeout"].includes(e?.code) && tries <= 2) {
      await addEvent(s, { event_type: "error", actor_type: "provider", provider_name: PROVIDER, result_status: "pending", result_summary: `${e.message} Trying again shortly (attempt ${tries + 1} of 3).` });
      return patchSession(s, { result: { ...s.result, flight_retries: tries, retry_after: new Date(Date.now() + (e.retryAfter || 5 * tries) * 1000).toISOString() } });
    }
    await addEvent(s, { event_type: "error", actor_type: "provider", provider_name: PROVIDER, result_status: "failed", result_summary: `No reliable results could be retrieved: ${e?.message || "Duffel failed"}. No flights were invented.` });
    return transition(s, "needs_attention", { last_error_code: e?.code || "unknown", last_error_message: e?.message || "Flight search failed." });
  }
}

/** The user chose an offer: refresh it live (5.11). In test mode, prepare the exact order for approval. */
export async function selectOffer(s: any, offerRowId: string, passengersIn?: any[]) {
  if (!["awaiting_selection", "research_completed"].includes(s.state)) throw new ConciergeError("Offers can only be chosen while the comparison is open.", 409, "bad_state");
  if (s.paused_at) throw new ConciergeError("This session is paused. Resume it first.", 409, "paused");
  const { data: row } = await c().from("flight_offers").select("*").eq("id", offerRowId).eq("session_id", s.id).maybeSingle();
  if (!row) throw new ConciergeError("Offer not found.", 404, "not_found");
  let fresh: Offer;
  try { fresh = normalizeDuffel(await D.getOffer(row.provider_offer_id)); }
  catch (e: any) {
    await addEvent(s, { event_type: "outcome", actor_type: "provider", provider_name: PROVIDER, action_type: "refresh_offer", result_status: "failed", result_summary: e?.code === "not_found" || e?.code === "offer_unavailable" ? "That offer is no longer available. Please choose another." : `The offer couldn't be refreshed: ${e?.message}` });
    throw new ConciergeError(e?.code === "not_found" || e?.code === "offer_unavailable" ? "That offer is no longer available." : "The offer couldn't be refreshed. Please try again.", 409, "offer_unavailable");
  }
  const changes = materialChanges(row.offer, fresh);
  await c().from("flight_offers").update({ offer: { ...fresh, reasons: row.offer.reasons }, total_amount: Number(fresh.total_amount), currency: fresh.currency, retrieved_at: fresh.retrieved_at, expires_at: fresh.expires_at, selected: true }).eq("id", row.id);
  await c().from("flight_offers").update({ selected: false }).eq("session_id", s.id).neq("id", row.id);
  await addEvent(s, { event_type: "outcome", actor_type: "provider", provider_name: PROVIDER, action_type: "refresh_offer", risk_level: "R0", result_status: "completed", result_summary: changes.length ? `The selected offer was refreshed. ${changes.join(" ")}` : `The selected offer was refreshed: still ${money(fresh)}.` });
  if (s.state === "research_completed") s = await transition(s, "awaiting_selection");
  if (D.duffelMode() !== "test") {
    await addEvent(s, { event_type: "outcome", actor_type: "system", result_status: "skipped", result_summary: "Booking isn't available yet: live checkout and payment haven't been set up and reviewed, so Sebastian can't buy tickets. No order or payment was made." });
    return { session: s, offer: fresh, changes, checkout: "not_configured" as const };
  }
  if (!passengersIn) return { session: s, offer: fresh, changes, checkout: "needs_passengers" as const, passenger_ids: fresh.passengers.map((p) => ({ id: p.id, type: p.type, age: p.age })) };
  const passengers = passengersIn.map((p) => PassengerInput.parse(p));
  if (passengers.length !== fresh.passengers.length || !fresh.passengers.every((p) => passengers.some((x) => x.id === p.id))) throw new ConciergeError("Please give details for every passenger in this offer.", 400, "passengers");
  const snapshot = { provider: "duffel", mode: "test", offer: fresh, passengers, payment: "Duffel test balance: no real money moves", order_type: "instant" };
  const approval = await requestApproval(s, { action_type: "create_flight_order", risk_level: "R3", provider_name: "Duffel (test mode)", target_summary: `${fresh.owner}, ${fresh.slices.map((x) => `${x.origin}→${x.destination}`).join(", ")}, total ${money(fresh)}`, snapshot, amount: Number(fresh.total_amount), currency: fresh.currency, expires_at: fresh.payment.price_guarantee_expires_at || fresh.expires_at });
  s = await transition(s, "awaiting_approval", { service_status: "awaiting_approval" });
  return { session: s, offer: fresh, changes, checkout: "awaiting_approval" as const, approval };
}

export async function approve(s: any, approvalId: string, uid: string) {
  const a = await approvalFor(s, approvalId);
  if (s.state !== "awaiting_approval") throw new ConciergeError("There's nothing waiting for approval.", 409, "bad_state");
  if (s.paused_at) throw new ConciergeError("This session is paused. Resume it first.", 409, "paused");
  if (!snapshotIntact(a)) { await decide(a, "invalidated", null, "Snapshot integrity check failed"); throw new ConciergeError("This approval can't be used. Please choose the offer again.", 409, "invalid_snapshot"); }
  if (a.expires_at && Date.parse(a.expires_at) < Date.now()) {
    await decide(a, "expired", null, "The offer's price guarantee ended");
    await addEvent(s, { event_type: "approval", actor_type: "system", approval_id: a.id, result_status: "failed", result_summary: "The offer expired before approval. Choose it again to get the latest price." });
    await transition(s, "awaiting_selection");
    throw new ConciergeError("This offer has expired. Please choose it again to get the latest price.", 409, "expired");
  }
  await decide(a, "approved", uid);
  await addEvent(s, { event_type: "approval", actor_type: "user", approval_id: a.id, risk_level: a.risk_level, result_status: "completed", result_summary: `You approved: ${a.target_summary}.` });
  return transition(s, "approved", { current_step: "refresh_before_order", result: { ...s.result, approval_id: a.id } });
}
export async function reject(s: any, approvalId: string, uid: string, reason?: string) {
  const a = await approvalFor(s, approvalId);
  await decide(a, "rejected", uid, reason);
  await addEvent(s, { event_type: "approval", actor_type: "user", approval_id: a.id, result_status: "completed", result_summary: "You declined. No order or payment was made." });
  return transition(s, "awaiting_selection", { service_status: "awaiting_user_selection" });
}

/** Immediately before ordering: refresh again; any material change invalidates the approval (4.3, 5.11). */
async function refreshBeforeOrder(s: any) {
  const a = await approvalFor(s, s.result.approval_id);
  if (a.status !== "approved" || !snapshotIntact(a)) return transition(s, "awaiting_selection", { last_error_code: "approval_invalid" }, "The approval is no longer valid. Please choose again.");
  let fresh: Offer;
  try { fresh = normalizeDuffel(await D.getOffer(a.action_snapshot.offer.provider_offer_id)); }
  catch (e: any) {
    await c().from("concierge_approvals").update({ status: "expired", decision_reason: "Offer unavailable at checkout" }).eq("id", a.id);
    await addEvent(s, { event_type: "outcome", actor_type: "provider", provider_name: PROVIDER, result_status: "failed", result_summary: "The offer is no longer available, so nothing was ordered. Please choose another." });
    return transition(s, "awaiting_selection");
  }
  const changes = materialChanges(a.action_snapshot.offer, fresh);
  if (changes.length) {
    await c().from("concierge_approvals").update({ status: "invalidated", decision_reason: changes.join(" ") }).eq("id", a.id);
    await addEvent(s, { event_type: "outcome", actor_type: "provider", provider_name: PROVIDER, action_type: "refresh_offer", result_status: "needs_user_action", result_summary: `${changes.join(" ")} Your earlier approval no longer applies; please review the new details.` });
    await requestApproval(s, { action_type: "create_flight_order", risk_level: "R3", provider_name: a.provider_name, target_summary: `${fresh.owner}, ${fresh.slices.map((x) => `${x.origin}→${x.destination}`).join(", ")}, total ${money(fresh)}`, snapshot: { ...a.action_snapshot, offer: fresh }, amount: Number(fresh.total_amount), currency: fresh.currency, expires_at: fresh.payment.price_guarantee_expires_at || fresh.expires_at });
    return transition(s, "awaiting_approval");
  }
  await addEvent(s, { event_type: "outcome", actor_type: "provider", provider_name: PROVIDER, action_type: "refresh_offer", result_status: "completed", result_summary: `Price re-checked just before ordering: unchanged at ${money(fresh)}.` });
  return transition(s, "completing", { current_step: "create_order" });
}

async function createOrder(s: any) {
  const a = await approvalFor(s, s.result.approval_id);
  if (D.duffelMode() !== "test") return transition(s, "needs_attention", { service_status: "payment_required", last_error_code: "checkout_not_configured", last_error_message: "Live checkout isn't set up." });
  const key = `appr-${a.id}`;
  const snap = a.action_snapshot;
  const { data: order, error } = await c().from("booking_orders").insert({ session_id: s.id, user_id: s.user_id, approval_id: a.id, provider: "duffel", idempotency_key: key, status: "submitting", total_amount: a.amount, currency: a.currency }).select("*").single();
  if (error) return transition(s, "needs_attention", { current_step: "reconcile_order", service_status: "booking_unknown" }, "An order for this approval was already started. Checking with Duffel before doing anything else.");
  await addEvent(s, { event_type: "action", actor_type: "worker", provider_name: PROVIDER, action_type: "create_flight_order", risk_level: "R3", approval_id: a.id, result_status: "running", result_summary: `Placing the approved order with Duffel (test mode), total ${a.currency} ${Number(a.amount).toFixed(2)}.` });
  try {
    const o = await D.createOrder({ offerId: snap.offer.provider_offer_id, passengers: snap.passengers, amount: snap.offer.total_amount, currency: snap.offer.currency, key });
    await c().from("booking_orders").update({ status: "booking_pending_confirmation", provider_order_id: o.id, booking_reference: o.booking_reference || null, updated_at: now() }).eq("id", order.id);
    await addEvent(s, { event_type: "outcome", actor_type: "provider", provider_name: PROVIDER, result_status: "completed", result_summary: `Duffel accepted the order (${o.id}). Verifying the booking reference…` });
    return transition(s, "verifying", { current_step: "verify_order", service_status: "booking_pending_confirmation", result: { ...s.result, order_id: order.id } });
  } catch (e: any) {
    if (e?.code === "timeout" || e?.code === "unavailable") {
      await c().from("booking_orders").update({ status: "booking_unknown", updated_at: now() }).eq("id", order.id);
      await addEvent(s, { event_type: "error", actor_type: "provider", provider_name: PROVIDER, result_status: "pending", result_summary: "Duffel didn't answer clearly, so the outcome is unknown. Sebastian will check with Duffel before trying anything again; it won't place a second order." });
      return transition(s, "needs_attention", { current_step: "reconcile_order", service_status: "booking_unknown", result: { ...s.result, order_id: order.id } });
    }
    await c().from("booking_orders").update({ status: "booking_failed", updated_at: now() }).eq("id", order.id);
    await addEvent(s, { event_type: "error", actor_type: "provider", provider_name: PROVIDER, result_status: "failed", result_summary: `Duffel didn't create the order: ${e?.message}. Nothing was booked.` });
    return transition(s, "awaiting_selection", { service_status: "booking_failed" });
  }
}

/** After an uncertain outcome: look the order up by Sebastian's key; never retry blindly (5.11, 14.3). */
async function reconcile(s: any) {
  const { data: order } = await c().from("booking_orders").select("*").eq("session_id", s.id).order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (!order) return transition(s, "awaiting_selection");
  const found = await D.findOrderByKey(order.idempotency_key);
  if (found) {
    await c().from("booking_orders").update({ status: "booking_pending_confirmation", provider_order_id: found.id, booking_reference: found.booking_reference || null, updated_at: now() }).eq("id", order.id);
    await addEvent(s, { event_type: "outcome", actor_type: "provider", provider_name: PROVIDER, result_status: "completed", result_summary: `Checked with Duffel: the order exists (${found.id}). Verifying it.` });
    return transition(s, "verifying", { current_step: "verify_order", result: { ...s.result, order_id: order.id } });
  }
  await c().from("booking_orders").update({ status: "booking_failed", updated_at: now() }).eq("id", order.id);
  await addEvent(s, { event_type: "outcome", actor_type: "provider", provider_name: PROVIDER, result_status: "completed", result_summary: "Checked with Duffel: no order exists for this request, so nothing was booked. You can choose and approve again." });
  return transition(s, "awaiting_selection", { service_status: "booking_failed" });
}

async function verifyOrder(s: any) {
  const { data: order } = await c().from("booking_orders").select("*").eq("id", s.result.order_id).single();
  const o = await D.getOrder(order.provider_order_id);
  if (!o?.booking_reference) {
    const tries = (s.result?.verify_tries || 0) + 1;
    if (tries < 5) return patchSession(s, { result: { ...s.result, verify_tries: tries, retry_after: new Date(Date.now() + 5000).toISOString() } });
    await addEvent(s, { event_type: "outcome", actor_type: "provider", provider_name: PROVIDER, result_status: "pending", result_summary: "Duffel hasn't returned a booking reference yet, so the booking isn't confirmed. Please check again later." });
    return transition(s, "needs_attention", { service_status: "booking_pending_confirmation" });
  }
  const itinerary = { booking_reference: o.booking_reference, provider_order_id: o.id, airline: o.owner?.name, total: `${o.total_currency} ${o.total_amount}`, mode: "Duffel test mode",
    slices: (o.slices || []).map((sl: any) => ({ from: sl.origin?.iata_code, to: sl.destination?.iata_code, segments: (sl.segments || []).map((g: any) => ({ flight: `${g.marketing_carrier?.iata_code}${g.marketing_carrier_flight_number}`, departs: g.departing_at, arrives: g.arriving_at, from: g.origin?.iata_code, to: g.destination?.iata_code, origin_terminal: g.origin_terminal || null })) })),
    reminder: "Check passport validity and entry requirements for your nationality with official sources before travelling. This is a reminder, not visa advice." };
  await c().from("booking_orders").update({ status: "booking_confirmed", booking_reference: o.booking_reference, summary: itinerary, updated_at: now() }).eq("id", order.id);
  const { data: art } = await c().from("concierge_artifacts").insert({ session_id: s.id, user_id: s.user_id, artifact_type: "itinerary", provider_reference: o.id, content: itinerary, sensitivity: "personal" }).select("id").single();
  await addEvent(s, { event_type: "outcome", actor_type: "provider", provider_name: PROVIDER, action_type: "create_flight_order", result_status: "completed", evidence_id: art?.id, result_summary: `Duffel confirmed booking reference ${o.booking_reference} (test mode: no real ticket).` });
  return transition(s, "completed", { service_status: "booking_confirmed", result: { ...s.result, itinerary } });
}

/** Hotels (5.9): Duffel Stays for live availability where enabled; otherwise real listings, clearly unchecked. */
async function hotelSearch(s: any, spec: BookingSpec) {
  const h = spec.hotel;
  const q = { destination: h.destination!, check_in: h.check_in!, check_out: h.check_out!, adults: spec.adults, children_ages: spec.children_ages, rooms: h.rooms };
  let at: { lat: number; lng: number } | null = null;
  try { const g = await geocodeText(q.destination); at = { lat: g.lat, lng: g.lng }; } catch {}
  let hotels: Hotel[] = [];
  if (D.duffelMode() !== "not_configured" && at) {
    await addEvent(s, { event_type: "action", actor_type: "worker", provider_name: "Duffel Stays", action_type: "search_hotels", risk_level: "R0", result_status: "running", result_summary: `Checking availability near ${q.destination}, ${q.check_in} to ${q.check_out}.` });
    try {
      hotels = await duffelStays(q, at);
      await addEvent(s, { event_type: "outcome", actor_type: "provider", provider_name: "Duffel Stays", result_status: "completed", result_summary: `Duffel Stays returned ${hotels.length} propert${hotels.length === 1 ? "y" : "ies"} with availability for your dates.` });
    } catch (e: any) {
      await addEvent(s, { event_type: "outcome", actor_type: "provider", provider_name: "Duffel Stays", result_status: "skipped", result_summary: `${e?.message || "Duffel Stays failed."} Live hotel availability couldn't be checked here.` });
    }
  }
  if (!hotels.length) {
    try {
      hotels = await hotelListings(q, at, { search: searchPlaces, tripadvisor: (n) => tripadvisorFind(n, "hotels") });
      const ta = hotels.filter((x) => x.tripadvisor).length;
      await addEvent(s, { event_type: "outcome", actor_type: "provider", provider_name: hotels[0]?.rating?.source || "Maps", action_type: "search_hotels", result_status: "completed",
        result_summary: hotels.length ? `Found ${hotels.length} hotels near ${q.destination}${ta ? `, with TripAdvisor ratings for ${ta}` : ""}. Sebastian hasn't checked their availability or prices: each has a "Check availability on Booking.com" link with your dates and guests filled in.` : `No hotels were found near ${q.destination}.` });
    } catch (e: any) {
      await addEvent(s, { event_type: "error", actor_type: "provider", result_status: "failed", result_summary: `Hotels couldn't be looked up: ${e?.message || "the map service failed"}. Nothing was invented.` });
    }
  }
  const ranked = rankHotels(hotels);
  if (ranked.length) await c().from("hotel_results").upsert(ranked.map((x, i) => ({ session_id: s.id, user_id: s.user_id, source: x.source, provider_ref: x.provider_ref, hotel: x, availability_checked: x.availability_checked, total_amount: x.total_amount ? Number(x.total_amount) : null, currency: x.currency, rank: i + 1 })), { onConflict: "session_id,source,provider_ref" });
  return transition(s, "reviewing", { current_step: "review" });
}

/** The user chose a stay. Recorded only (R1): Sebastian doesn't book hotels, and says so. */
export async function selectHotel(s: any, hotelRowId: string) {
  if (!["awaiting_selection", "research_completed"].includes(s.state)) throw new ConciergeError("Stays can be chosen while the comparison is open.", 409, "bad_state");
  const { data: row } = await c().from("hotel_results").select("*").eq("id", hotelRowId).eq("session_id", s.id).maybeSingle();
  if (!row) throw new ConciergeError("Hotel not found.", 404, "not_found");
  await c().from("hotel_results").update({ selected: false }).eq("session_id", s.id);
  await c().from("hotel_results").update({ selected: true }).eq("id", row.id);
  const h = row.hotel as Hotel;
  await addEvent(s, { event_type: "outcome", actor_type: "user", action_type: "shortlist", risk_level: "R1", result_status: "completed",
    result_summary: h.availability_checked ? `You chose ${h.name} (${h.currency} ${h.total_amount} for ${h.nights} nights, from Duffel Stays). Booking stays through Sebastian isn't set up yet, so nothing was booked.` : `You chose ${h.name}. Sebastian hasn't booked it or checked its availability: use "Check availability on Booking.com" to see live rooms and prices for your dates.` });
  return { session: s, hotel: h };
}
