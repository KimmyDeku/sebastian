// Google Calendar connector (CLAUDE.md section 6). All provider-specific code lives here.
import type { CalEvent } from "../types";

const API = "https://www.googleapis.com/calendar/v3";
export const SCOPES = {
  read: ["openid", "email", "https://www.googleapis.com/auth/calendar.readonly"],
  read_write: ["openid", "email", "https://www.googleapis.com/auth/calendar.events", "https://www.googleapis.com/auth/calendar.calendarlist.readonly"],
};
export class GoogleError extends Error { constructor(msg: string, public status: number, public code: "reauth" | "rate_limited" | "not_found" | "forbidden" | "conflict" | "gone" | "provider") { super(msg); } }

const site = () => (process.env.SITE_URL || process.env.NEXT_PUBLIC_SITE_URL || "https://sebastianai.co.zw").replace(/\/$/, "");
export const redirectUri = () => `${site()}/api/calendar/google/callback`;
const clientId = () => process.env.GOOGLE_CLIENT_ID || process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || "";
export const googleConfigured = () => !!(clientId() && process.env.GOOGLE_CLIENT_SECRET);

export function authUrl(state: string, mode: "read" | "read_write") {
  const q = new URLSearchParams({ client_id: clientId(), redirect_uri: redirectUri(), response_type: "code", scope: SCOPES[mode].join(" "), access_type: "offline", prompt: "consent", include_granted_scopes: "true", state });
  return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
}
async function tokenCall(params: Record<string, string>) {
  const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: clientId(), client_secret: process.env.GOOGLE_CLIENT_SECRET || "", ...params }), signal: AbortSignal.timeout(15000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new GoogleError(j.error_description || j.error || "Google sign-in failed.", r.status, j.error === "invalid_grant" ? "reauth" : "provider");
  return j as { access_token: string; refresh_token?: string; expires_in: number; scope: string; id_token?: string };
}
export const exchangeCode = (code: string) => tokenCall({ code, redirect_uri: redirectUri(), grant_type: "authorization_code" });
export const refreshAccess = (refresh: string) => tokenCall({ refresh_token: refresh, grant_type: "refresh_token" });
export async function revoke(token: string) { await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(token)}`, { method: "POST" }).catch(() => {}); }
export function accountFromIdToken(idToken?: string): { sub?: string; email?: string } {
  try { return JSON.parse(Buffer.from(String(idToken).split(".")[1], "base64url").toString()); } catch { return {}; }
}

/** One Google API call, with retries for rate limits and brief outages (exponential backoff with jitter). */
async function call(token: string, path: string, init: RequestInit = {}, attempt = 0): Promise<any> {
  const r = await fetch(path.startsWith("http") ? path : `${API}${path}`, { ...init, headers: { Authorization: `Bearer ${token}`, "content-type": "application/json", ...(init.headers || {}) }, signal: AbortSignal.timeout(20000) });
  if (r.status === 204) return null;
  const j = await r.json().catch(() => ({}));
  if (r.ok) return j;
  const retryable = r.status === 429 || r.status >= 500 || (r.status === 403 && /rateLimit|userRateLimit/i.test(JSON.stringify(j)));
  if (retryable && attempt < 3) {
    const wait = Number(r.headers.get("retry-after")) * 1000 || Math.min(8000, 500 * 2 ** attempt) + Math.random() * 300;
    await new Promise((res) => setTimeout(res, wait));
    return call(token, path, init, attempt + 1);
  }
  const msg = j?.error?.message || `Google Calendar returned ${r.status}.`;
  throw new GoogleError(msg, r.status, r.status === 401 ? "reauth" : r.status === 404 ? "not_found" : r.status === 410 ? "gone" : r.status === 412 ? "conflict" : r.status === 403 ? "forbidden" : retryable ? "rate_limited" : "provider");
}

export async function listCalendars(token: string) {
  const out: any[] = []; let page = "";
  do { const j = await call(token, `/users/me/calendarList?maxResults=250${page ? `&pageToken=${page}` : ""}`); out.push(...(j.items || [])); page = j.nextPageToken || ""; } while (page);
  return out.map((c) => ({ id: c.id as string, name: (c.summaryOverride || c.summary || c.id) as string, timezone: c.timeZone as string, role: c.accessRole as string, primary: !!c.primary }));
}

/** Events in a window (recurring events expanded), optionally only those changed since `updatedMin`. Handles pagination. */
export async function listEvents(token: string, calendarId: string, o: { timeMin: string; timeMax: string; updatedMin?: string }) {
  const out: any[] = []; let page = "";
  do {
    const q = new URLSearchParams({ singleEvents: "true", showDeleted: "true", maxResults: "250", timeMin: o.timeMin, timeMax: o.timeMax, ...(o.updatedMin ? { updatedMin: o.updatedMin } : {}), ...(page ? { pageToken: page } : {}) });
    const j = await call(token, `/calendars/${encodeURIComponent(calendarId)}/events?${q}`);
    out.push(...(j.items || [])); page = j.nextPageToken || "";
  } while (page);
  return out;
}
export const getEvent = (token: string, calendarId: string, id: string) => call(token, `/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(id)}`);
export const insertEvent = (token: string, calendarId: string, body: any) => call(token, `/calendars/${encodeURIComponent(calendarId)}/events?sendUpdates=none`, { method: "POST", body: JSON.stringify(body) });
/** Patch with the stored etag: if someone changed the event in Google meanwhile, Google refuses (412) instead of overwriting. */
export const patchEvent = (token: string, calendarId: string, id: string, body: any, etag?: string | null) =>
  call(token, `/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(id)}?sendUpdates=none`, { method: "PATCH", body: JSON.stringify(body), headers: etag ? { "If-Match": etag } : {} });
export const deleteEvent = (token: string, calendarId: string, id: string) => call(token, `/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(id)}?sendUpdates=none`, { method: "DELETE" });

/** Google event -> unified event row. Event text is stored as untrusted data and never treated as instructions. */
export function normalize(g: any, cal: { id: string; provider_calendar_id: string; availability_only: boolean; calendar_timezone?: string | null }, userId: string) {
  const allDay = !!g.start?.date;
  const tz = g.start?.timeZone || cal.calendar_timezone || "UTC";
  const start = allDay ? `${g.start.date}T00:00:00Z` : new Date(g.start?.dateTime).toISOString();
  const end = allDay ? `${g.end?.date || g.start.date}T00:00:00Z` : new Date(g.end?.dateTime || g.start?.dateTime).toISOString();
  const attendees = (g.attendees || []).map((a: any) => ({ email: a.email, name: a.displayName, self: !!a.self, responseStatus: a.responseStatus }));
  const hidden = cal.availability_only;
  return {
    user_id: userId, title: hidden ? "Busy" : String(g.summary || "(No title)").slice(0, 200), description: hidden ? null : g.description ? String(g.description).slice(0, 4000) : null,
    category: "other", event_type: attendees.filter((a: any) => !a.self).length || g.hangoutLink ? "meeting" : "appointment",
    start_at: start, end_at: end, timezone: tz, all_day: allDay, status: g.status === "cancelled" ? "cancelled" : g.status === "tentative" ? "tentative" : "confirmed",
    priority: "normal", flexibility: "fixed", location: hidden ? null : g.location || null, meeting_url: hidden ? null : g.hangoutLink || null, attendees: hidden ? [] : attendees,
    owner_source: "google", source_calendar_id: cal.id, provider: "google", provider_calendar_id: cal.provider_calendar_id, provider_event_id: g.id,
    provider_etag: g.etag || null, provider_updated_at: g.updated || null, organizer_self: g.organizer ? !!g.organizer.self : true,
    recurring_event_id: g.recurringEventId || null, sync_status: "synced", deleted_at: g.status === "cancelled" ? new Date().toISOString() : null,
  };
}
/** Unified event -> Google body (only the fields Sebastian manages). */
export function toGoogle(e: Pick<CalEvent, "title" | "description" | "start_at" | "end_at" | "timezone" | "all_day" | "location">) {
  const d = (iso: string) => iso.slice(0, 10);
  return {
    summary: e.title, description: e.description || undefined, location: e.location || undefined,
    start: e.all_day ? { date: d(e.start_at) } : { dateTime: e.start_at, timeZone: e.timezone },
    end: e.all_day ? { date: d(e.end_at) } : { dateTime: e.end_at, timeZone: e.timezone },
    source: { title: "Sebastian", url: site() },
  };
}
