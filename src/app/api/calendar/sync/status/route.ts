import { db } from "@/lib/server/push";
import { withUser } from "@/lib/calendar/server/http";
export const runtime = "nodejs";
export const GET = (req: Request) => withUser(req, async (uid) => {
  const c = db();
  const [{ data: conns }, { count: pending }, { count: failed }] = await Promise.all([
    c.from("calendar_connections").select("id, provider_account_id, connection_status, last_successful_sync_at, last_sync_attempt_at, sync_error_code").eq("user_id", uid).neq("connection_status", "disconnected"),
    c.from("calendar_events").select("id", { count: "exact", head: true }).eq("user_id", uid).eq("sync_status", "pending").is("deleted_at", null),
    c.from("calendar_events").select("id", { count: "exact", head: true }).eq("user_id", uid).in("sync_status", ["failed", "conflict"]).is("deleted_at", null),
  ]);
  return { connections: conns || [], pendingChanges: pending || 0, failedChanges: failed || 0 };
});
