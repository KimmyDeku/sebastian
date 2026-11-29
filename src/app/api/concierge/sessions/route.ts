import { z } from "zod";
import { db } from "@/lib/server/push";
import { useFeature } from "@/lib/server/paywall";
import { withOwner } from "@/lib/concierge/server/http";
import { createSession, listSessions, addEvent, ConciergeError } from "@/lib/concierge/server/store";
import { BookingInput, bookingTitle } from "@/lib/concierge/booking-types";
export const runtime = "nodejs";

export const GET = (req: Request) => withOwner(req, async (uid) => ({ sessions: await listSessions(uid) }));

/** Starts a Concierge session. Booking searches count against the Booking allowance (admins unlimited). */
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  return withOwner(req, async (uid) => {
    const { service } = z.object({ service: z.enum(["booking", "discover", "scheduling"]) }).parse(body);
    if (service !== "booking") throw new ConciergeError("This Concierge service isn't available yet.", 400, "not_available");
    const spec = BookingInput.parse(body.booking);
    const { count } = await db().from("concierge_sessions").select("id", { count: "exact", head: true }).eq("user_id", uid).gte("created_at", new Date(Date.now() - 3600e3).toISOString());
    if ((count || 0) >= 20) throw new ConciergeError("You've started a lot of sessions in the last hour. Please wait a little.", 429, "rate_limited");
    const gate = await useFeature(req, "booking");
    if (gate.response) return gate.response;
    const title = bookingTitle(spec);
    const s = await createSession(uid, "booking", title, `${title}. ${spec.hotel.enabled ? `Hotel ${spec.hotel.check_in} to ${spec.hotel.check_out}.` : "No hotel."}`, spec);
    await addEvent(s, { event_type: "state", actor_type: "system", result_status: "completed", result_summary: "Session created." });
    return { ref: s.public_session_ref };
  });
}
