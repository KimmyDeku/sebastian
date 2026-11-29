import { db } from "@/lib/server/push";
import { withUser, body } from "@/lib/calendar/server/http";
import { decrypt } from "@/lib/calendar/server/crypto";
import { revoke } from "@/lib/calendar/server/google";
import { audit, CalError } from "@/lib/calendar/server/service";
export const runtime = "nodejs";

/** Disconnects Google: revokes access at Google, deletes stored tokens, and hides imported Google events. */
export const POST = (req: Request) => withUser(req, async (uid) => {
  const { connection_id } = await body(req);
  const c = db();
  const { data: conn } = await c.from("calendar_connections").select("*").eq("id", connection_id).eq("user_id", uid).maybeSingle();
  if (!conn) throw new CalError("Connection not found.", 404, "not_found");
  for (const t of [conn.encrypted_refresh_token, conn.encrypted_access_token]) if (t) { try { await revoke(decrypt(t)); } catch {} }
  await c.from("calendar_connections").update({ connection_status: "disconnected", encrypted_access_token: null, encrypted_refresh_token: null, token_expiry: null, updated_at: new Date().toISOString() }).eq("id", conn.id);
  const { data: cals } = await c.from("connected_calendars").select("id").eq("connection_id", conn.id);
  const ids = (cals || []).map((x: any) => x.id);
  if (ids.length) {
    await c.from("calendar_events").update({ deleted_at: new Date().toISOString() }).eq("user_id", uid).eq("owner_source", "google").in("source_calendar_id", ids).is("deleted_at", null);
    await c.from("calendar_events").update({ sync_status: "local", provider_event_id: null, provider_etag: null, source_calendar_id: null }).eq("user_id", uid).eq("owner_source", "sebastian").in("source_calendar_id", ids);
    await c.from("connected_calendars").delete().in("id", ids);
  }
  await audit(uid, { operation: "google_disconnected", calendar_ref: conn.provider_account_id, decision: "user", verification: "verified" });
  return {};
});
