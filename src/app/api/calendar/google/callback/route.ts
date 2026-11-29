import { db } from "@/lib/server/push";
import { verifyState, encrypt } from "@/lib/calendar/server/crypto";
import * as G from "@/lib/calendar/server/google";
import { syncConnection, audit } from "@/lib/calendar/server/service";
export const runtime = "nodejs";
export const maxDuration = 60;

/** Google sends the user back here: exchange the code on the server, store tokens encrypted, discover calendars, import. */
export async function GET(req: Request) {
  const u = new URL(req.url);
  const back = (q: string) => Response.redirect(`${G.redirectUri().replace(/\/api\/calendar\/google\/callback$/, "")}/calendar?${q}`, 302);
  if (u.searchParams.get("error")) return back("google=cancelled");
  const st = verifyState<{ uid: string; mode: "read" | "read_write" }>(u.searchParams.get("state") || "");
  const code = u.searchParams.get("code");
  if (!st || !code) return back("google=invalid");
  try {
    const t = await G.exchangeCode(code);
    const acct = G.accountFromIdToken(t.id_token);
    const scopes = String(t.scope || "").split(" ").filter(Boolean);
    const c = db();
    const { data: conn, error } = await c.from("calendar_connections").upsert({
      user_id: st.uid, provider: "google", provider_account_id: acct.email || acct.sub || "google", connection_status: "connected", oauth_scopes: scopes,
      encrypted_access_token: encrypt(t.access_token), ...(t.refresh_token ? { encrypted_refresh_token: encrypt(t.refresh_token) } : {}),
      token_expiry: new Date(Date.now() + t.expires_in * 1000).toISOString(), sync_error_code: null, updated_at: new Date().toISOString(),
    }, { onConflict: "user_id,provider,provider_account_id" }).select("*").single();
    if (error || !conn) throw new Error(error?.message || "Couldn't save the connection.");
    const cals = await G.listCalendars(t.access_token);
    const canWrite = scopes.some((s) => s.endsWith("/calendar.events"));
    const { data: existing } = await c.from("connected_calendars").select("provider_calendar_id").eq("connection_id", conn.id);
    const known = new Set((existing || []).map((x: any) => x.provider_calendar_id));
    const rows = cals.filter((x) => !known.has(x.id)).map((x) => ({ connection_id: conn.id, user_id: st.uid, provider_calendar_id: x.id, calendar_name: x.name, calendar_timezone: x.timezone, access_role: x.role, is_primary: x.primary,
      is_selected_for_sync: x.primary, sync_direction: canWrite && x.primary && ["owner", "writer"].includes(x.role) ? "read_write" : "read", availability_only: x.role === "freeBusyReader" }));
    if (rows.length) await c.from("connected_calendars").insert(rows);
    await audit(st.uid, { operation: "google_connected", calendar_ref: conn.provider_account_id, next: { scopes, calendars: cals.length }, decision: "user", verification: "verified" });
    const r = await syncConnection(st.uid, conn.id, true);
    return back(r.ok ? `google=connected&imported=${r.changed}` : "google=sync_failed");
  } catch (e: any) {
    console.error("google callback", e?.message);
    return back("google=error");
  }
}
