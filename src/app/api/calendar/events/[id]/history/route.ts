import { db } from "@/lib/server/push";
import { withUser } from "@/lib/calendar/server/http";
export const runtime = "nodejs";
/** What Sebastian did with this event, and why (17). */
export const GET = (req: Request, { params }: { params: { id: string } }) => withUser(req, async (uid) => {
  const { data } = await db().from("calendar_audit").select("operation, previous, next, reason, decision, provider_status, verification, created_at").eq("user_id", uid).eq("event_id", params.id).order("created_at", { ascending: false }).limit(50);
  return { history: data || [] };
});
