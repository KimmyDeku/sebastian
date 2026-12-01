// Runs sessions one bounded step at a time, and builds what the session window shows. Server-only.
import { db } from "@/lib/server/push";
import { RUNNING } from "../engine";
import { duffelMode } from "../duffel";
import { ownedSession, claim, release, transition, patchSession, addEvent, ConciergeError } from "./store";
import { bookingStep } from "./booking";

export const providerStatus = () => ({
  flights: { provider: "Duffel", status: duffelMode() },
  hotels: { provider: duffelMode() === "not_configured" ? "Google Maps + TripAdvisor (availability not checked)" : "Duffel Stays if enabled, otherwise Google Maps + TripAdvisor", status: duffelMode() === "not_configured" ? ("listings_only" as const) : ("stays_if_enabled" as const) },
  places: { provider: "Google Places", status: process.env.GOOGLE_MAPS_API_KEY ? "configured" : "not_configured" },
});

/** Runs the next step if the session is working and not paused. Safe to call repeatedly (leases prevent overlap). */
export async function advance(uid: string, ref: string) {
  let s = await ownedSession(uid, ref);
  const waitingToRetry = s.result?.retry_after && Date.parse(s.result.retry_after) > Date.now();
  const runnable = RUNNING.includes(s.state) || (s.state === "needs_attention" && s.current_step === "reconcile_order");
  if (s.paused_at || !runnable || waitingToRetry) return s;
  const claimed = await claim(s);
  if (!claimed) return s;
  try {
    s = claimed;
    if (s.service_type === "booking") s = await bookingStep(s);
  } catch (e: any) {
    const fresh = await ownedSession(uid, ref);
    await addEvent(fresh, { event_type: "error", actor_type: "system", result_status: "failed", result_summary: e instanceof ConciergeError ? e.message : `Something went wrong: ${e?.message || e}. Nothing further was done.` });
    if (!["completed", "cancelled", "failed"].includes(fresh.state)) s = await transition(fresh, "needs_attention", { last_error_code: e?.code || "internal", last_error_message: String(e?.message || e).slice(0, 300) });
  } finally { await release(s.id); }
  return ownedSession(uid, ref);
}

export async function control(uid: string, ref: string, action: "pause" | "resume" | "stop" | "finish") {
  const s = await ownedSession(uid, ref);
  if (action === "pause") {
    if (s.paused_at) return s;
    await addEvent(s, { event_type: "instruction", actor_type: "user", result_status: "completed", result_summary: "You paused the session. No new steps will start." });
    return patchSession(s, { paused_at: new Date().toISOString() });
  }
  if (action === "resume") {
    if (!s.paused_at) return s;
    await addEvent(s, { event_type: "instruction", actor_type: "user", result_status: "completed", result_summary: "You resumed the session. Offers and prices are re-checked before anything is booked." });
    return patchSession(s, { paused_at: null });
  }
  if (action === "stop") {
    if (["completed", "cancelled", "failed"].includes(s.state)) return s;
    await db().from("concierge_approvals").update({ status: "invalidated", decided_at: new Date().toISOString(), decision_reason: "Session stopped" }).eq("session_id", s.id).eq("status", "pending");
    const { data: confirmed } = await db().from("booking_orders").select("booking_reference").eq("session_id", s.id).eq("status", "booking_confirmed").limit(1);
    await addEvent(s, { event_type: "instruction", actor_type: "user", result_status: "completed", result_summary: confirmed?.length ? `You stopped the session. Booking ${confirmed[0].booking_reference} was already confirmed and isn't cancelled by stopping.` : "You stopped the session. Nothing further will be done; nothing was booked." });
    return transition(s, "cancelled");
  }
  if (s.state !== "awaiting_selection") throw new ConciergeError("You can finish once the comparison is ready.", 409, "bad_state");
  return transition(s, "research_completed", { service_status: "research_completed" }, "Finished without booking. No order or payment was made.");
}

/** Everything the session window shows: state, events, approvals, offers, orders and the itinerary. */
export async function snapshot(uid: string, ref: string) {
  const s = await ownedSession(uid, ref);
  const c = db();
  const [ev, ap, of, or] = await Promise.all([
    c.from("concierge_session_events").select("id, event_type, actor_type, occurred_at, provider_name, action_type, intent_summary, result_status, result_summary, risk_level, approval_id").eq("session_id", s.id).order("id").limit(300),
    c.from("concierge_approvals").select("id, action_type, risk_level, provider_name, target_summary, action_snapshot, amount, currency, status, requested_at, expires_at, decided_at").eq("session_id", s.id).order("requested_at", { ascending: false }).limit(5),
    c.from("flight_offers").select("id, offer, labels, rank, selected, retrieved_at, expires_at").eq("session_id", s.id).order("rank").limit(40),
    c.from("booking_orders").select("status, provider_order_id, booking_reference, total_amount, currency, summary, created_at").eq("session_id", s.id).order("created_at", { ascending: false }),
  ]);
  const { data: hotels } = await c.from("hotel_results").select("id, hotel, availability_checked, rank, selected, retrieved_at").eq("session_id", s.id).order("rank").limit(20);
  // Passenger details are shown only inside the pending approval, and never in the timeline.
  const approvals = (ap.data || []).map((a: any) => ({ ...a, action_snapshot: a.status === "pending" ? a.action_snapshot : { offer: a.action_snapshot?.offer } }));
  const { task_spec, ...session } = s;
  return { session: { ...session, task_spec }, events: ev.data || [], approvals, offers: of.data || [], hotels: hotels || [], orders: or.data || [], providers: providerStatus() };
}
