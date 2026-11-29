import { z } from "zod";
import { db } from "@/lib/server/push";
import { withUser, body } from "@/lib/calendar/server/http";
import { CalError, audit } from "@/lib/calendar/server/service";
export const runtime = "nodejs";

/** Connections (never tokens) and their calendars. */
export const GET = (req: Request) => withUser(req, async (uid) => {
  const c = db();
  const [{ data: conns }, { data: cals }] = await Promise.all([
    c.from("calendar_connections").select("id, provider, provider_account_id, connection_status, oauth_scopes, last_successful_sync_at, last_sync_attempt_at, sync_error_code").eq("user_id", uid).neq("connection_status", "disconnected"),
    c.from("connected_calendars").select("id, connection_id, calendar_name, calendar_timezone, access_role, is_primary, is_selected_for_sync, sync_direction, availability_only, allow_delete, last_synced_at").eq("user_id", uid).order("is_primary", { ascending: false }),
  ]);
  return { connections: (conns || []).map((x: any) => ({ ...x, can_write: (x.oauth_scopes || []).some((s: string) => s.endsWith("/calendar.events")) })), calendars: cals || [] };
});

const Patch = z.object({ id: z.string().uuid(), is_selected_for_sync: z.boolean().optional(), sync_direction: z.enum(["read", "read_write"]).optional(), availability_only: z.boolean().optional(), allow_delete: z.boolean().optional() });
/** Per-calendar settings (6.2): monitor, details or availability only, write, delete. */
export const PATCH = (req: Request) => withUser(req, async (uid) => {
  const p = Patch.parse(await body(req));
  const c = db();
  const { data: cal } = await c.from("connected_calendars").select("*, calendar_connections(oauth_scopes)").eq("id", p.id).eq("user_id", uid).maybeSingle();
  if (!cal) throw new CalError("Calendar not found.", 404, "not_found");
  const writableRole = ["owner", "writer"].includes(cal.access_role);
  const scopeOk = (cal.calendar_connections?.oauth_scopes || []).some((s: string) => s.endsWith("/calendar.events"));
  if ((p.sync_direction === "read_write" || p.allow_delete) && !(writableRole && scopeOk)) throw new CalError(!scopeOk ? "Reconnect Google Calendar with write access first." : "This calendar is read-only for your account.", 400, "not_writable");
  const { id, ...fields } = p;
  await c.from("connected_calendars").update(fields).eq("id", id);
  await audit(uid, { operation: "calendar_settings", calendar_ref: cal.calendar_name, previous: { is_selected_for_sync: cal.is_selected_for_sync, sync_direction: cal.sync_direction, availability_only: cal.availability_only, allow_delete: cal.allow_delete }, next: fields, decision: "user" });
  return {};
});
