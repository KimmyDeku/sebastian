// The Calendar application service (CLAUDE.md 4, 6, 7, 9, 10, 12, 15, 17). Server-only.
// Every calendar action happens here: policy check -> provider write (if any) -> verify -> local write -> audit.
import { randomUUID } from "crypto";
import { db } from "@/lib/server/push";
import { sendNotifyEmail } from "@/lib/server/notify";
import { DEFAULT_PREFS, type CalEvent, type Prefs } from "../types";
import { detectConflicts, leastDisruptive, interval } from "../conflicts";
import { findSlots } from "../slots";
import { evaluate } from "../policy";
import * as G from "./google";
import { encrypt, decrypt } from "./crypto";

export class CalError extends Error { constructor(msg: string, public status = 400, public code = "bad_request") { super(msg); } }
const c = () => db();
const now = () => new Date().toISOString();
const DAY = 86400000;

/* ---------- Audit (17) ---------- */
export async function audit(uid: string, a: { operation: string; event_id?: string | null; calendar_ref?: string | null; previous?: any; next?: any; reason?: string; decision?: string; approval_id?: string | null; provider_status?: string; verification?: string; correlation_id?: string }) {
  await c().from("calendar_audit").insert({ user_id: uid, ...a, correlation_id: a.correlation_id || randomUUID() });
}

/* ---------- Preferences (5.5) ---------- */
export async function getPrefs(uid: string): Promise<Prefs> {
  const { data } = await c().from("scheduling_preferences").select("*").eq("user_id", uid).maybeSingle();
  if (data) return { ...DEFAULT_PREFS, ...data } as Prefs;
  await c().from("scheduling_preferences").insert({ user_id: uid });
  return DEFAULT_PREFS;
}
export async function setPrefs(uid: string, patch: Partial<Prefs>) {
  await getPrefs(uid);
  const { error } = await c().from("scheduling_preferences").update({ ...patch, updated_at: now() }).eq("user_id", uid);
  if (error) throw new CalError(error.message, 500, "db");
  await audit(uid, { operation: "preferences_updated", next: patch, decision: "user" });
  return getPrefs(uid);
}

/* ---------- Connections and tokens (5.1, 6.7) ---------- */
async function connectionFor(uid: string, connectionId: string) {
  const { data } = await c().from("calendar_connections").select("*").eq("id", connectionId).eq("user_id", uid).maybeSingle();
  if (!data) throw new CalError("Calendar connection not found.", 404, "not_found");
  return data;
}
/** A valid Google access token, refreshed on the server when it is about to expire. */
export async function accessToken(conn: any): Promise<string> {
  if (conn.connection_status === "disconnected") throw new CalError("Google Calendar is disconnected.", 409, "disconnected");
  if (conn.encrypted_access_token && conn.token_expiry && Date.parse(conn.token_expiry) > Date.now() + 60000) return decrypt(conn.encrypted_access_token);
  if (!conn.encrypted_refresh_token) throw new CalError("Please reconnect Google Calendar.", 401, "reauth");
  try {
    const t = await G.refreshAccess(decrypt(conn.encrypted_refresh_token));
    const expiry = new Date(Date.now() + t.expires_in * 1000).toISOString();
    await c().from("calendar_connections").update({ encrypted_access_token: encrypt(t.access_token), token_expiry: expiry, updated_at: now() }).eq("id", conn.id);
    conn.encrypted_access_token = encrypt(t.access_token); conn.token_expiry = expiry;
    return t.access_token;
  } catch (e: any) {
    if (e?.code === "reauth") { await c().from("calendar_connections").update({ connection_status: "reauthorization_required", sync_error_code: "invalid_grant", updated_at: now() }).eq("id", conn.id); throw new CalError("Google access was revoked or expired. Please reconnect Google Calendar.", 401, "reauth"); }
    throw e;
  }
}
const canWrite = (conn: any) => (conn?.oauth_scopes || []).some((s: string) => s.endsWith("/calendar.events") || s.endsWith("/auth/calendar"));
async function calendarRow(uid: string, id: string | null | undefined) {
  if (!id) return null;
  const { data } = await c().from("connected_calendars").select("*, calendar_connections(*)").eq("id", id).eq("user_id", uid).maybeSingle();
  return data;
}
const writable = (cal: any) => !!cal && cal.sync_direction === "read_write" && ["owner", "writer"].includes(cal.access_role) && canWrite(cal.calendar_connections) && cal.calendar_connections?.connection_status !== "disconnected";
/** Where Sebastian writes its own events: the selected, writable primary calendar (if any). */
export async function writeTarget(uid: string) {
  const { data } = await c().from("connected_calendars").select("*, calendar_connections(*)").eq("user_id", uid).eq("is_selected_for_sync", true).order("is_primary", { ascending: false });
  return (data || []).find(writable) || null;
}

/* ---------- Events (5.3) ---------- */
export async function listEvents(uid: string, from: string, to: string, includeDeleted = false): Promise<CalEvent[]> {
  let q = c().from("calendar_events").select("*").eq("user_id", uid).lt("start_at", to).gt("end_at", from).order("start_at").limit(2000);
  if (!includeDeleted) q = q.is("deleted_at", null);
  const [{ data, error }, { data: cals }] = await Promise.all([q, c().from("connected_calendars").select("id, availability_only, is_selected_for_sync").eq("user_id", uid)]);
  if (error) throw new CalError(error.message, 500, "db");
  const hidden = new Set((cals || []).filter((x: any) => x.availability_only).map((x: any) => x.id));
  const off = new Set((cals || []).filter((x: any) => !x.is_selected_for_sync).map((x: any) => x.id));
  return (data || []).filter((e: any) => !(e.source_calendar_id && off.has(e.source_calendar_id))).map((e: any) => (hidden.has(e.source_calendar_id) ? { ...e, title: "Busy", description: null, location: null, meeting_url: null, attendees: [], availability_only: true } : e));
}
async function getEvent(uid: string, id: string): Promise<CalEvent & Record<string, any>> {
  const { data } = await c().from("calendar_events").select("*").eq("id", id).eq("user_id", uid).maybeSingle();
  if (!data || data.deleted_at) throw new CalError("Event not found.", 404, "not_found");
  return data;
}
const sameStart = (g: any, iso: string) => g?.start?.dateTime ? Date.parse(g.start.dateTime) === Date.parse(iso) : g?.start?.date === iso.slice(0, 10);

/** Writes a Sebastian event to Google, then reads it back to verify before marking it synced. */
async function pushToGoogle(uid: string, ev: any, target: any, correlation: string) {
  await c().from("calendar_events").update({ sync_status: "pending" }).eq("id", ev.id);
  try {
    const token = await accessToken(target.calendar_connections);
    const created = await G.insertEvent(token, target.provider_calendar_id, G.toGoogle(ev));
    const check = await G.getEvent(token, target.provider_calendar_id, created.id);
    const ok = check?.id === created.id && sameStart(check, ev.start_at);
    await c().from("calendar_events").update({ provider: "google", provider_calendar_id: target.provider_calendar_id, provider_event_id: created.id, provider_etag: check?.etag || created.etag, provider_updated_at: check?.updated || null, source_calendar_id: target.id, organizer_self: true, sync_status: ok ? "synced" : "failed" }).eq("id", ev.id);
    await audit(uid, { operation: "google_write", event_id: ev.id, calendar_ref: target.calendar_name, provider_status: "created", verification: ok ? "verified" : "failed", correlation_id: correlation });
    return ok ? "synced" : "failed";
  } catch (e: any) {
    await c().from("calendar_events").update({ sync_status: "failed" }).eq("id", ev.id);
    await audit(uid, { operation: "google_write", event_id: ev.id, calendar_ref: target.calendar_name, provider_status: `error: ${String(e?.message || e).slice(0, 200)}`, verification: "failed", correlation_id: correlation });
    return "failed";
  }
}

export async function createEvent(uid: string, input: any, actor: "user" | "agent" = "user") {
  const correlation = randomUUID();
  const { write_to_google, reminder_rules, ...fields } = input;
  const prefs = await getPrefs(uid);
  if (actor === "agent") { const d = evaluate("create", null, prefs, "agent"); if (!d.allowed || !d.autonomous) throw new CalError(d.reasons.join(" "), 403, "approval_required"); }
  const { data: ev, error } = await c().from("calendar_events").insert({ ...fields, user_id: uid, owner_source: "sebastian", sync_status: "local", created_by: actor, reminder_rules: reminder_rules ?? prefs.reminder_defaults }).select("*").single();
  if (error) throw new CalError(error.message, 500, "db");
  await audit(uid, { operation: "event_created", event_id: ev.id, next: { title: ev.title, start_at: ev.start_at, end_at: ev.end_at }, decision: actor, verification: "verified", correlation_id: correlation });
  let google: string | null = null;
  if (write_to_google) {
    const target = await writeTarget(uid);
    google = target ? await pushToGoogle(uid, ev, target, correlation) : "not_connected";
  }
  await monitorUser(uid, { from: new Date(Date.parse(ev.start_at) - DAY).toISOString(), to: new Date(Date.parse(ev.end_at) + DAY).toISOString() }).catch(() => null);
  const { data: fresh } = await c().from("calendar_events").select("*").eq("id", ev.id).single();
  return { event: fresh, google };
}

/**
 * Updates an event. Stale versions are refused. For events that live in Google, Google is changed first
 * (with the stored etag, so a concurrent edit there is never overwritten) and read back; only then is
 * Sebastian's copy updated. On failure the original event is preserved.
 */
export async function updateEvent(uid: string, id: string, patch: any, actor: "user" | "agent", opts: { approvalId?: string; decision?: string; reason?: string } = {}) {
  const correlation = randomUUID();
  const ev = await getEvent(uid, id);
  const { expected_version, reason, ...fields } = patch;
  if (expected_version !== ev.version) throw new CalError("This event changed since you opened it. Please reload and try again.", 409, "stale_version");
  const moving = (fields.start_at && fields.start_at !== ev.start_at) || (fields.end_at && fields.end_at !== ev.end_at);
  const prefs = await getPrefs(uid);
  const cal = await calendarRow(uid, ev.source_calendar_id);
  const linked = !!ev.provider_event_id && !!cal;
  const d = evaluate(moving ? "move" : "update", ev, prefs, actor, { calendarWritable: linked ? writable(cal) : undefined, newStart: fields.start_at });
  if (!d.allowed) throw new CalError(d.reasons.join(" "), 403, "not_allowed");
  if (actor === "agent" && !d.autonomous && !opts.approvalId) throw new CalError(d.reasons.join(" "), 403, "approval_required");
  if (ev.owner_source === "google" && Object.keys(fields).some((k) => !["start_at", "end_at", "title", "description", "location", "category", "priority", "flexibility", "user_locked", "auto_reschedule_allowed", "requires_approval", "travel_buffer_before_minutes", "travel_buffer_after_minutes", "deadline_at", "reminder_rules", "event_type"].includes(k)))
    throw new CalError("That field can't be changed on a Google Calendar event here.", 400, "field_not_allowed");
  const next = { ...ev, ...fields };
  let providerStatus = "not_applicable", verification = "not_applicable", etag = ev.provider_etag, syncStatus = ev.sync_status;
  const googleFields = ["start_at", "end_at", "title", "description", "location"].some((k) => k in fields);
  if (linked && googleFields) {
    if (!writable(cal)) throw new CalError("This Google calendar is read-only for Sebastian.", 403, "not_allowed");
    try {
      const token = await accessToken(cal.calendar_connections);
      const res = await G.patchEvent(token, ev.provider_calendar_id!, ev.provider_event_id!, G.toGoogle(next), ev.provider_etag);
      const check = await G.getEvent(token, ev.provider_calendar_id!, ev.provider_event_id!);
      verification = sameStart(check, next.start_at) ? "verified" : "failed";
      etag = check?.etag || res?.etag; providerStatus = "updated"; syncStatus = verification === "verified" ? "synced" : "failed";
      if (verification !== "verified") throw new CalError("Google Calendar didn't confirm the change, so nothing was changed.", 502, "verification_failed");
    } catch (e: any) {
      if (e?.code === "conflict") {
        await c().from("calendar_events").update({ sync_status: "conflict" }).eq("id", id);
        await audit(uid, { operation: "edit_conflict", event_id: id, previous: { start_at: ev.start_at }, next: fields, reason: "Changed in Google Calendar at the same time", provider_status: "412 precondition failed", verification: "failed", correlation_id: correlation });
        throw new CalError("This event was changed in Google Calendar at the same time. Sync, then try again.", 409, "provider_conflict");
      }
      await audit(uid, { operation: moving ? "move_failed" : "update_failed", event_id: id, previous: { start_at: ev.start_at, end_at: ev.end_at }, next: fields, reason: opts.reason || reason, decision: opts.decision || actor, approval_id: opts.approvalId, provider_status: String(e?.message || e).slice(0, 200), verification: "failed", correlation_id: correlation });
      throw e instanceof CalError ? e : new CalError(`Google Calendar didn't accept the change: ${e?.message || e}. Your event is unchanged.`, 502, "provider_error");
    }
  }
  const { data: saved, error } = await c().from("calendar_events").update({ ...fields, provider_etag: etag, sync_status: syncStatus, version: ev.version + 1, updated_at: now(), ...(moving && actor === "agent" ? { auto_moves: (ev.auto_moves || 0) + (opts.approvalId ? 0 : 1) } : {}) })
    .eq("id", id).eq("user_id", uid).eq("version", ev.version).select("*").maybeSingle();
  if (error) throw new CalError(error.message, 500, "db");
  if (!saved) throw new CalError("This event changed at the same moment. Please reload and try again.", 409, "stale_version");
  await audit(uid, { operation: moving ? "event_moved" : "event_updated", event_id: id, calendar_ref: cal?.calendar_name || null, previous: { title: ev.title, start_at: ev.start_at, end_at: ev.end_at }, next: fields, reason: opts.reason || reason, decision: opts.decision || actor, approval_id: opts.approvalId, provider_status: providerStatus, verification, correlation_id: correlation });
  await monitorUser(uid, { from: new Date(Math.min(Date.parse(ev.start_at), Date.parse(saved.start_at)) - DAY).toISOString(), to: new Date(Math.max(Date.parse(ev.end_at), Date.parse(saved.end_at)) + DAY).toISOString() }).catch(() => null);
  return { event: saved, google: linked && googleFields ? syncStatus : null };
}

export async function deleteEvent(uid: string, id: string, expectedVersion: number, actor: "user" | "agent" = "user") {
  const correlation = randomUUID();
  const ev = await getEvent(uid, id);
  if (expectedVersion !== ev.version) throw new CalError("This event changed since you opened it. Please reload.", 409, "stale_version");
  const cal = await calendarRow(uid, ev.source_calendar_id);
  const prefs = await getPrefs(uid);
  const sebastianCopy = ev.owner_source === "sebastian";
  const d = evaluate("delete", ev, prefs, actor, { calendarWritable: cal ? writable(cal) : undefined, deleteAllowed: sebastianCopy || !!cal?.allow_delete });
  if (!d.allowed) throw new CalError(d.reasons.join(" "), 403, "not_allowed");
  if (actor === "agent") throw new CalError("Deleting always needs your approval.", 403, "approval_required");
  let providerStatus = "not_applicable";
  if (ev.provider_event_id && cal) {
    if (!writable(cal)) throw new CalError("This Google calendar is read-only for Sebastian, so the event stays there.", 403, "not_allowed");
    try { await G.deleteEvent(await accessToken(cal.calendar_connections), ev.provider_calendar_id!, ev.provider_event_id); providerStatus = "deleted"; }
    catch (e: any) { if (e?.code === "gone" || e?.code === "not_found") providerStatus = "already_gone"; else throw new CalError(`Google Calendar didn't delete it: ${e?.message}. Nothing was changed.`, 502, "provider_error"); }
  }
  await c().from("calendar_events").update({ deleted_at: now(), status: "cancelled", version: ev.version + 1, updated_at: now() }).eq("id", id);
  await audit(uid, { operation: "event_deleted", event_id: id, calendar_ref: cal?.calendar_name || null, previous: { title: ev.title, start_at: ev.start_at }, decision: actor, provider_status: providerStatus, verification: "verified", correlation_id: correlation });
  await monitorUser(uid, { from: new Date(Date.parse(ev.start_at) - DAY).toISOString(), to: new Date(Date.parse(ev.end_at) + DAY).toISOString() }).catch(() => null);
}

/* ---------- Google sync (6.3, 6.4, 6.6, 6.7) ---------- */
/**
 * Imports or refreshes the selected calendars of a connection within a window (30 days back, 180 ahead).
 * Incremental runs fetch only events changed since the last sync ("updatedMin"); a full run also
 * tombstones local copies that no longer exist in Google. Progress is saved per calendar, so a failure
 * part-way never loses what was already synced.
 */
export async function syncConnection(uid: string, connectionId: string, full = false) {
  const conn = await connectionFor(uid, connectionId);
  if (conn.connection_status === "disconnected") return { ok: false, error: "disconnected" };
  await c().from("calendar_connections").update({ connection_status: "syncing", last_sync_attempt_at: now() }).eq("id", conn.id);
  const timeMin = new Date(Date.now() - 30 * DAY).toISOString(), timeMax = new Date(Date.now() + 180 * DAY).toISOString();
  const { data: cals } = await c().from("connected_calendars").select("*").eq("connection_id", conn.id).eq("is_selected_for_sync", true).eq("sync_enabled", true);
  let changed = 0, removed = 0, failed = 0;
  try {
    const token = await accessToken(conn);
    for (const cal of cals || []) {
      try {
        const incremental = !full && cal.last_synced_at;
        const started = now();
        const items = await G.listEvents(token, cal.provider_calendar_id, { timeMin, timeMax, updatedMin: incremental ? new Date(Date.parse(cal.last_synced_at) - 5 * 60000).toISOString() : undefined });
        const rows = items.filter((g: any) => g.id && (g.start || g.status === "cancelled")).map((g: any) => g.status === "cancelled" && !g.start ? null : G.normalize(g, cal, uid)).filter(Boolean) as any[];
        // Cancelled instances that only carry an id: tombstone them.
        const cancelledIds = items.filter((g: any) => g.status === "cancelled").map((g: any) => g.id);
        // Sebastian-owned events written to Google keep Sebastian as their owner.
        const { data: mine } = await c().from("calendar_events").select("provider_event_id").eq("user_id", uid).eq("provider_calendar_id", cal.provider_calendar_id).eq("owner_source", "sebastian");
        const ownIds = new Set((mine || []).map((m: any) => m.provider_event_id));
        const upserts = rows.filter((r) => !ownIds.has(r.provider_event_id));
        for (let i = 0; i < upserts.length; i += 200) {
          const { error } = await c().from("calendar_events").upsert(upserts.slice(i, i + 200), { onConflict: "user_id,provider,provider_calendar_id,provider_event_id" });
          if (error) throw new Error(error.message);
        }
        changed += upserts.length;
        if (cancelledIds.length) { await c().from("calendar_events").update({ deleted_at: now(), status: "cancelled" }).eq("user_id", uid).eq("provider_calendar_id", cal.provider_calendar_id).in("provider_event_id", cancelledIds).is("deleted_at", null); removed += cancelledIds.length; }
        if (full) {
          const seen = new Set(items.map((g: any) => g.id));
          const { data: local } = await c().from("calendar_events").select("id, provider_event_id").eq("user_id", uid).eq("provider_calendar_id", cal.provider_calendar_id).eq("owner_source", "google").is("deleted_at", null).gte("start_at", timeMin).lte("start_at", timeMax);
          const gone = (local || []).filter((l: any) => !seen.has(l.provider_event_id)).map((l: any) => l.id);
          if (gone.length) { await c().from("calendar_events").update({ deleted_at: now(), status: "cancelled" }).in("id", gone); removed += gone.length; }
        }
        await c().from("connected_calendars").update({ last_synced_at: started }).eq("id", cal.id);
      } catch (e: any) {
        if (e?.code === "reauth" || e?.status === 401) throw e;
        failed++;
        await audit(uid, { operation: "sync_calendar_failed", calendar_ref: cal.calendar_name, provider_status: String(e?.message || e).slice(0, 200), verification: "failed" });
      }
    }
    const status = failed ? "sync_failed" : "synced";
    await c().from("calendar_connections").update({ connection_status: status, ...(failed ? { sync_error_code: "partial" } : { last_successful_sync_at: now(), sync_error_code: null }), updated_at: now() }).eq("id", conn.id);
    await audit(uid, { operation: full ? "full_sync" : "incremental_sync", calendar_ref: conn.provider_account_id, next: { changed, removed, failedCalendars: failed }, provider_status: status, verification: failed ? "partial" : "verified" });
    await monitorUser(uid).catch(() => null);
    return { ok: !failed, changed, removed, failedCalendars: failed, status };
  } catch (e: any) {
    const reauth = e?.code === "reauth" || e?.status === 401;
    await c().from("calendar_connections").update({ connection_status: reauth ? "reauthorization_required" : "sync_failed", sync_error_code: reauth ? "reauth" : String(e?.message || e).slice(0, 80), updated_at: now() }).eq("id", conn.id);
    return { ok: false, error: e?.message || String(e), status: reauth ? "reauthorization_required" : "sync_failed" };
  }
}

/* ---------- Monitoring and rescheduling (7, 9.6, 10, 11) ---------- */
function quiet(prefs: Prefs) {
  if (!prefs.quiet_start || !prefs.quiet_end) return false;
  const p = new Intl.DateTimeFormat("en-GB", { timeZone: prefs.timezone, hourCycle: "h23", hour: "2-digit", minute: "2-digit" }).format(new Date());
  const [s, e] = [prefs.quiet_start, prefs.quiet_end];
  return s < e ? p >= s && p < e : p >= s || p < e;
}
async function notify(uid: string, prefs: Prefs, subject: string, body: { title: string; intro?: string; lines?: string[]; url?: string; button?: string }) {
  if (quiet(prefs)) return "deferred_quiet_hours";
  const { data } = await c().auth.admin.getUserById(uid).catch(() => ({ data: null as any }));
  const to = data?.user?.email; if (!to) return "no_address";
  const r = await sendNotifyEmail(to, subject, body).catch(() => ({ ok: false }));
  return r.ok ? "sent" : "failed";
}
const when = (iso: string, tz: string) => new Date(iso).toLocaleString("en-GB", { timeZone: tz, weekday: "long", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/**
 * Re-checks a window of the user's calendar: saves findings (deduplicated by key), resolves ones that
 * no longer apply, and for each new conflict either moves a flexible task (when the user's autonomy
 * settings allow it) or creates a proposal for approval.
 */
export async function monitorUser(uid: string, range: { from?: string; to?: string } = {}) {
  const prefs = await getPrefs(uid);
  const from = range.from || new Date(Date.now() - DAY).toISOString(), to = range.to || new Date(Date.now() + 30 * DAY).toISOString();
  const events = await listEvents(uid, from, to);
  const findings = detectConflicts(events, prefs);
  const { data: existing } = await c().from("calendar_findings").select("*").eq("user_id", uid).in("status", ["open", "awaiting_approval"]);
  const keys = new Set(findings.map((f) => f.key));
  // Findings that no longer apply are resolved: either all their events were re-checked in this window
  // and no longer clash, or one of their events was deleted or cancelled.
  const gone = (existing || []).filter((x: any) => !keys.has(x.finding_key));
  if (gone.length) {
    const ids = Array.from(new Set(gone.flatMap((x: any) => x.event_ids || [])));
    const { data: alive } = await c().from("calendar_events").select("id,start_at,end_at").in("id", ids).is("deleted_at", null).neq("status", "cancelled");
    const live = new Map((alive || []).map((e: any) => [e.id, e]));
    for (const x of gone) {
      const evs = (x.event_ids || []).map((id: string) => live.get(id));
      if (evs.some((e: any) => !e) || evs.every((e: any) => e.start_at < to && e.end_at > from)) await c().from("calendar_findings").update({ status: "resolved", updated_at: now() }).eq("id", x.id);
    }
  }
  const known = new Map((existing || []).map((x: any) => [x.finding_key, x]));
  let created = 0, moved = 0, proposed = 0;
  for (const f of findings) {
    if (known.has(f.key)) continue;
    const { data: row } = await c().from("calendar_findings").upsert({ user_id: uid, finding_key: f.key, finding_type: f.type, severity: f.severity, event_ids: f.event_ids, explanation: f.explanation, status: "open", updated_at: now() }, { onConflict: "user_id,finding_key" }).select("*").single();
    if (!row || row.status === "dismissed") continue;
    created++;
    if (prefs.autonomy_level === 0 || !["overlap", "insufficient_buffer"].includes(f.type)) {
      if (f.severity !== "low" && !row.notified_at) { await notify(uid, prefs, "Schedule conflict detected", { title: "Schedule conflict detected", intro: f.explanation, url: "/calendar", button: "Open your calendar" }); await c().from("calendar_findings").update({ notified_at: now() }).eq("id", row.id); }
      continue;
    }
    const [A, B] = f.event_ids.map((id) => events.find((e) => e.id === id)!);
    const mover = A && B ? leastDisruptive(A, B) : null;
    const other = mover && (mover.id === A.id ? B : A);
    const dur = mover ? (Date.parse(mover.end_at) - Date.parse(mover.start_at)) / 60000 : 0;
    const slots = mover ? findSlots({ durationMinutes: dur, from: mover.start_at, to: new Date(Math.min(Date.parse(mover.start_at) + 14 * DAY, mover.deadline_at ? Date.parse(mover.deadline_at) : Infinity)).toISOString(), deadline: mover.deadline_at, ignoreEventIds: [mover.id] }, events, prefs, 3) : [];
    const cal = mover ? await calendarRow(uid, (mover as any).source_calendar_id) : null;
    const decision = mover && slots[0] ? evaluate("move", mover, prefs, "agent", { calendarWritable: cal ? writable(cal) : undefined, newStart: slots[0].start }) : null;
    if (!mover || !slots[0] || !decision?.allowed) {
      const alt = slots.length ? ` I found ${slots.length === 1 ? "an available time" : "available times"}: ${slots.map((s) => when(s.start, prefs.timezone)).join(" or ")}.` : "";
      await notify(uid, prefs, "Schedule conflict detected", { title: "Schedule conflict detected", intro: `${f.explanation}${alt}`, url: "/calendar", button: "Sort it out" });
      await c().from("calendar_findings").update({ notified_at: now(), suggestions: slots }).eq("id", row.id);
      continue;
    }
    const reason = `Avoids overlap with ${other?.availability_only ? "another commitment" : other?.title}.`;
    if (decision.autonomous) {
      try {
        const end = new Date(Date.parse(slots[0].start) + dur * 60000).toISOString();
        const r = await updateEvent(uid, mover.id, { expected_version: mover.version, start_at: slots[0].start, end_at: end }, "agent", { decision: "autonomous", reason });
        await c().from("calendar_findings").update({ status: "resolved", updated_at: now() }).eq("id", row.id);
        moved++;
        await notify(uid, prefs, "Schedule optimised", { title: "Schedule optimised", intro: `I moved your flexible ${mover.title} from ${when(mover.start_at, prefs.timezone)} to ${when(slots[0].start, prefs.timezone)}. ${reason}${r.google === "synced" ? " Your Google Calendar has been updated." : r.google ? " Google Calendar couldn't be updated yet." : ""}`, url: "/calendar", button: "See your calendar" });
      } catch (e: any) { await audit(uid, { operation: "autonomous_move_skipped", event_id: mover.id, reason: String(e?.message || e).slice(0, 200), decision: "denied" }); }
      continue;
    }
    // A proposal, unless one is already waiting or the user rejected this event's proposal at this version.
    const { data: prior } = await c().from("calendar_proposals").select("id,status,event_version").eq("user_id", uid).eq("event_id", mover.id).in("status", ["awaiting_approval", "rejected"]);
    if ((prior || []).some((p: any) => p.status === "awaiting_approval" || p.event_version === mover.version)) continue;
    const end = new Date(Date.parse(slots[0].start) + dur * 60000).toISOString();
    const { data: prop } = await c().from("calendar_proposals").insert({ user_id: uid, event_id: mover.id, finding_id: row.id, event_version: mover.version, current_start: mover.start_at, current_end: mover.end_at, proposed_start: slots[0].start, proposed_end: end, reason, resolves: [f.key], updates_google: !!(mover as any).provider_event_id }).select("*").single();
    await c().from("calendar_findings").update({ status: "awaiting_approval", suggestions: slots, notified_at: now() }).eq("id", row.id);
    proposed++;
    await audit(uid, { operation: "reschedule_proposed", event_id: mover.id, previous: { start_at: mover.start_at }, next: { start_at: slots[0].start }, reason, decision: "awaiting_approval", approval_id: prop?.id });
    await notify(uid, prefs, `Approve a change: ${mover.availability_only ? "an event" : mover.title}`, { title: "Sebastian suggests a new time", intro: `${f.explanation} I suggest moving ${mover.title} from ${when(mover.start_at, prefs.timezone)} to ${when(slots[0].start, prefs.timezone)}.`, lines: decision.reasons, url: "/calendar", button: "Approve or choose another time" });
  }
  return { findings: findings.length, created, moved, proposed };
}

/** A proposal the user starts ("Choose another time"). */
export async function createProposal(uid: string, eventId: string, start: string, reason = "Chosen by you") {
  const ev = await getEvent(uid, eventId);
  const dur = Date.parse(ev.end_at) - Date.parse(ev.start_at);
  const { data, error } = await c().from("calendar_proposals").insert({ user_id: uid, event_id: ev.id, event_version: ev.version, current_start: ev.start_at, current_end: ev.end_at, proposed_start: start, proposed_end: new Date(Date.parse(start) + dur).toISOString(), reason, updates_google: !!ev.provider_event_id }).select("*").single();
  if (error) throw new CalError(error.message, 500, "db");
  return data;
}

/** Runs an approved proposal after re-checking that nothing changed and that the new time is free. */
export async function approveProposal(uid: string, id: string) {
  const { data: p } = await c().from("calendar_proposals").select("*").eq("id", id).eq("user_id", uid).maybeSingle();
  if (!p) throw new CalError("Proposal not found.", 404, "not_found");
  if (p.status !== "awaiting_approval") throw new CalError(`This proposal is already ${p.status.replace("_", " ")}.`, 409, "not_pending");
  if (Date.parse(p.expires_at) < Date.now()) { await c().from("calendar_proposals").update({ status: "expired" }).eq("id", id); throw new CalError("This proposal has expired. Please ask Sebastian for a fresh suggestion.", 409, "expired"); }
  const ev = await getEvent(uid, p.event_id);
  if (ev.version !== p.event_version || ev.start_at !== p.current_start) { await c().from("calendar_proposals").update({ status: "expired" }).eq("id", id); throw new CalError("The event changed after this suggestion was made, so it wasn't applied.", 409, "stale_proposal"); }
  const events = await listEvents(uid, new Date(Date.parse(p.proposed_start) - DAY).toISOString(), new Date(Date.parse(p.proposed_end) + DAY).toISOString());
  const moved = { ...ev, start_at: p.proposed_start, end_at: p.proposed_end } as CalEvent;
  const [ms_, me_] = interval(moved, true);
  const clash = events.find((e) => e.id !== ev.id && e.status !== "cancelled" && !e.all_day && interval(e, true)[0] < me_ && ms_ < interval(e, true)[1]);
  if (clash) { await c().from("calendar_proposals").update({ status: "failed", decided_at: now() }).eq("id", id); throw new CalError(`That time is no longer free: it now overlaps ${clash.title}.`, 409, "new_conflict"); }
  try {
    const r = await updateEvent(uid, ev.id, { expected_version: ev.version, start_at: p.proposed_start, end_at: p.proposed_end }, "user", { approvalId: id, decision: "approved", reason: p.reason });
    await c().from("calendar_proposals").update({ status: "executed", decided_at: now() }).eq("id", id);
    if (p.finding_id) await c().from("calendar_findings").update({ status: "resolved", updated_at: now() }).eq("id", p.finding_id);
    return { ok: true, event: r.event, google: r.google };
  } catch (e) {
    await c().from("calendar_proposals").update({ status: "failed", decided_at: now() }).eq("id", id);
    throw e;
  }
}
export async function rejectProposal(uid: string, id: string) {
  const { data: p } = await c().from("calendar_proposals").update({ status: "rejected", decided_at: now() }).eq("id", id).eq("user_id", uid).eq("status", "awaiting_approval").select("*").maybeSingle();
  if (!p) throw new CalError("Proposal not found or no longer pending.", 404, "not_found");
  if (p.finding_id) await c().from("calendar_findings").update({ status: "open", updated_at: now() }).eq("id", p.finding_id);
  await audit(uid, { operation: "reschedule_rejected", event_id: p.event_id, approval_id: id, decision: "user" });
}
export async function expireProposals() {
  await c().from("calendar_proposals").update({ status: "expired" }).eq("status", "awaiting_approval").lt("expires_at", now());
}

/* ---------- Reminders (11.2 to 11.5) ---------- */
/**
 * Sends reminders that fell due in the last `windowMinutes` (the background job runs every 10-15 minutes).
 * Each reminder is sent once (deduplicated in the audit log), uses the event's real current time (so
 * moved or cancelled events never get stale reminders), respects quiet hours, and records truthfully
 * whether it was delivered.
 */
export async function sendDueReminders(windowMinutes = 15) {
  const t = Date.now();
  const { data: evs } = await c().from("calendar_events").select("id, user_id, title, start_at, end_at, location, meeting_url, reminder_rules, all_day, timezone").is("deleted_at", null).neq("status", "cancelled")
    .gte("start_at", new Date(t).toISOString()).lte("start_at", new Date(t + 8 * DAY).toISOString()).limit(1000);
  let sent = 0;
  for (const e of evs || []) {
    for (const mins of (e.reminder_rules || []) as number[]) {
      const due = Date.parse(e.start_at) - mins * 60000;
      if (due > t || due <= t - windowMinutes * 60000) continue;
      const key = `${e.id}:${mins}:${e.start_at}`;
      const { count } = await c().from("calendar_audit").select("id", { count: "exact", head: true }).eq("user_id", e.user_id).eq("operation", "reminder").eq("correlation_id", key);
      if (count) continue;
      const prefs = await getPrefs(e.user_id);
      if (quiet(prefs) && mins < 60) continue; // short reminders during quiet hours are skipped, not sent late
      // Context (11.3): what comes just before, so the reminder is useful, not just a title.
      const { data: before } = await c().from("calendar_events").select("title, end_at").eq("user_id", e.user_id).is("deleted_at", null).lt("end_at", e.start_at).gte("end_at", new Date(Date.parse(e.start_at) - 3 * 3600000).toISOString()).order("end_at", { ascending: false }).limit(1);
      const lead = mins >= 1440 ? "tomorrow" : mins >= 60 ? `in ${Math.round(mins / 60)} hour${mins >= 120 ? "s" : ""}` : `in ${mins} minutes`;
      const gap = before?.[0] ? Math.round((Date.parse(e.start_at) - Date.parse(before[0].end_at)) / 60000) : null;
      const status = await notify(e.user_id, prefs, `${e.title} ${lead}`, { title: `${e.title} ${lead}`,
        intro: `${when(e.start_at, prefs.timezone)}${e.location ? `, at ${e.location}` : ""}.${gap !== null ? ` Your previous commitment ends ${gap} minutes before, so you have ${gap} minutes to prepare.` : ""}`,
        url: e.meeting_url || "/calendar", button: e.meeting_url ? "Join" : "Open your calendar" });
      await audit(e.user_id, { operation: "reminder", event_id: e.id, reason: `${mins} minutes before`, provider_status: status, verification: status === "sent" ? "verified" : "failed", correlation_id: key });
      if (status === "sent") sent++;
    }
  }
  return sent;
}
