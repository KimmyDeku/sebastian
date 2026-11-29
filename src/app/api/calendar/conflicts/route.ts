import { z } from "zod";
import { db } from "@/lib/server/push";
import { withUser, body } from "@/lib/calendar/server/http";
import { monitorUser, audit } from "@/lib/calendar/server/service";
export const runtime = "nodejs";
export const maxDuration = 45;
/** Open findings and proposals waiting for approval. ?refresh=1 re-runs monitoring first. */
export const GET = (req: Request) => withUser(req, async (uid) => {
  if (new URL(req.url).searchParams.get("refresh")) await monitorUser(uid);
  const c = db();
  const [{ data: findings }, { data: proposals }] = await Promise.all([
    c.from("calendar_findings").select("id, finding_type, severity, event_ids, explanation, suggestions, status, detected_at").eq("user_id", uid).in("status", ["open", "awaiting_approval"]).order("detected_at", { ascending: false }).limit(50),
    c.from("calendar_proposals").select("id, event_id, current_start, current_end, proposed_start, proposed_end, reason, updates_google, expires_at, status, calendar_events(title)").eq("user_id", uid).eq("status", "awaiting_approval").gt("expires_at", new Date().toISOString()).order("created_at", { ascending: false }),
  ]);
  return { findings: findings || [], proposals: proposals || [] };
});
export const POST = (req: Request) => withUser(req, async (uid) => {
  const { finding_id } = z.object({ finding_id: z.string().uuid(), action: z.literal("dismiss") }).parse(await body(req));
  await db().from("calendar_findings").update({ status: "dismissed", updated_at: new Date().toISOString() }).eq("id", finding_id).eq("user_id", uid);
  await audit(uid, { operation: "finding_dismissed", reason: finding_id, decision: "user" });
  return {};
});
