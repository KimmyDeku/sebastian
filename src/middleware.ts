import { NextResponse, type NextRequest, type NextFetchEvent } from "next/server";
import { screen, userText, politeReply } from "@/lib/security/guard";

/**
 * Trial gate for Sebastian's server functions (the ones that use paid APIs).
 * Switched on by NEXT_PUBLIC_TRIAL_DAYS and/or NEXT_PUBLIC_TRIAL_END_DATE.
 * - Requests must come from a signed-in Supabase account.
 * - Each account can use them for TRIAL_DAYS after signing up (and never after TRIAL_END_DATE).
 * - Emails in TRIAL_EXEMPT_EMAILS (for example, yours) are never cut off.
 */
export const config = { matcher: ["/api/:path*"] };

// Always available (each has its own protection): the Slack agent, feedback, the reminder scheduler, payment callbacks and images.
const OPEN = [/^\/api\/concierge\//, /^\/api\/activity/, /^\/api\/admin\//, /^\/api\/feedback/, /^\/api\/plans/, /^\/api\/paywall\//, /^\/api\/calendar\//, /^\/api\/slack\//, /^\/api\/notify\//, /^\/api\/contact/, /^\/api\/waitlist/, /^\/api\/push\/run/, /^\/api\/billing\/paynow-result/, /^\/api\/places\/photo/, /^\/api\/images\//];
const cache = new Map<string, { email: string; created: number; until: number }>();

/* ------------------------------------------------------------------------------------------------
 * AI gateway: every AI request is screened here first (prompt injection, harmful content, other people's
 * data), paused accounts are stopped, and incidents are reported to the admin in the background.
 * Text the user didn't write (emails, documents) is defended by context isolation instead (see guard.ts).
 * ---------------------------------------------------------------------------------------------- */
const GUARD_SKIP = [/^\/api\/(admin|billing|feedback|activity|plans|paywall|push|notify|images|places\/photo|calendar\/google|slack|security|download|waitlist|contact)\b/, /^\/api\/concierge\/sessions\/[^/]+\/(advance|control|approvals|select|select-hotel|input|frame)\b/];
const blocks = new Map<string, { until: number; checked: number }>();
const subOf = (token: string) => { try { return JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).sub as string; } catch { return null; } };
/** When this user's AI features are paused until (0 if not). Read with the server key; cached for a minute. */
async function pausedUntil(token: string): Promise<number> {
  const sub = subOf(token), url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!sub || !url || !key || !/^[0-9a-f-]{36}$/i.test(sub)) return 0;
  const hit = blocks.get(sub);
  if (hit && Date.now() - hit.checked < 60000) return hit.until;
  const r = await fetch(`${url}/rest/v1/security_blocks?select=until&user_id=eq.${sub}&until=gt.${new Date().toISOString()}`, { headers: { apikey: key, Authorization: `Bearer ${key}` } }).catch(() => null);
  const rows = r && r.ok ? await r.json().catch(() => []) : [];
  const until = rows[0]?.until ? Date.parse(rows[0].until) : 0;
  if (blocks.size > 5000) blocks.clear();
  blocks.set(sub, { until, checked: Date.now() });
  return until;
}
async function gateway(req: NextRequest, event: NextFetchEvent): Promise<NextResponse | null> {
  const path = req.nextUrl.pathname;
  if (req.method !== "POST" || GUARD_SKIP.some((r) => r.test(path)) || !(req.headers.get("content-type") || "").includes("application/json")) return null;
  if (Number(req.headers.get("content-length") || 0) > 2_000_000) return null;
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (token && (await pausedUntil(token)) > Date.now()) return NextResponse.json({ ok: false, code: "security_pause", error: "Sebastian has paused AI features on your account for a little while because of unusual activity. Please try again later." }, { status: 429 });
  const body = await req.clone().json().catch(() => null);
  const v = screen(userText(path, body));
  if (v.action === "allow") return null;
  const secret = process.env.SECURITY_REPORT_SECRET || process.env.CRON_SECRET || process.env.BILLING_SECRET;
  if (v.report && secret) event.waitUntil(fetch(`${req.nextUrl.origin}/api/security/report`, { method: "POST", headers: { "content-type": "application/json", "x-sebastian-guard": secret, ...(token ? { authorization: `Bearer ${token}` } : {}), "x-forwarded-for": req.headers.get("x-forwarded-for") || "" },
    body: JSON.stringify({ category: v.category, severity: v.severity, action: v.action === "support" ? "supported" : "refused", route: path, reasons: v.reasons, excerpt: userText(path, body).slice(0, 400) }) }).catch(() => {}));
  const reply = politeReply(v);
  if (path === "/api/chat") return NextResponse.json({ ok: true, reply, guard: v.category });
  return NextResponse.json({ ok: false, code: "guard_refused", error: reply, guard: v.category }, { status: 400 });
}

export async function middleware(req: NextRequest, event: NextFetchEvent) {
  const guarded = await gateway(req, event);
  if (guarded) return guarded;
  const days = Number(process.env.NEXT_PUBLIC_TRIAL_DAYS || 0);
  const endDate = process.env.NEXT_PUBLIC_TRIAL_END_DATE || "";
  if (!days && !endDate) return NextResponse.next();
  if (OPEN.some((r) => r.test(req.nextUrl.pathname))) return NextResponse.next();

  const deny = (code: string, error: string, status = 403) => NextResponse.json({ ok: false, code, error }, { status });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anon) return deny("not_configured", "Sign-in isn't set up on the server.", 503);
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) return deny("sign_in_required", "Please sign in to use Sebastian.", 401);

  // Check the sign-in with Supabase (remembered for a few minutes).
  let u = cache.get(token);
  if (!u || u.until < Date.now()) {
    const r = await fetch(`${url}/auth/v1/user`, { headers: { Authorization: `Bearer ${token}`, apikey: anon } }).catch(() => null);
    if (!r || !r.ok) return deny("sign_in_required", "Your session has expired. Please sign in again.", 401);
    const j = await r.json();
    u = { email: String(j.email || "").toLowerCase(), created: new Date(j.created_at).getTime(), until: Date.now() + 5 * 60000 };
    if (cache.size > 1000) cache.clear();
    cache.set(token, u);
  }

  const exempt = (process.env.TRIAL_EXEMPT_EMAILS || "").toLowerCase().split(/[,\s]+/).filter(Boolean);
  if (exempt.includes(u.email)) { const res = NextResponse.next(); res.headers.set("x-sebastian-trial", "exempt"); return res; }

  const ends = Math.min(days ? u.created + days * 86400000 : Infinity, endDate ? new Date(endDate).getTime() : Infinity);
  if (Date.now() > ends) return deny("trial_ended", "Your free trial of Sebastian has ended. Thank you for testing it!");
  const res = NextResponse.next();
  res.headers.set("x-sebastian-trial", new Date(ends).toISOString());
  return res;
}
