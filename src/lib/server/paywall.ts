/**
 * Sebastian's paywall (CLAUDE.md 20-23). Server-side only: the browser is never trusted for access.
 *
 *   const gate = await useFeature(req, "recipes");
 *   if (gate.response) return gate.response;     // 401 sign-in, or 402 paywall
 *   ... do the work ...; on failure: await gate.release();
 *
 * Admins (ADMIN_EMAILS, default kimberlyrmunyoro@gmail.com) are never limited. Paying users with an
 * active entitlement use the premium quota (usually unlimited). Everyone else uses the free quota,
 * counted atomically in the database so simultaneous requests can't get past it.
 */
import { db } from "./push";
import { userFromRequest } from "./notify";

export type Feature = "recipes" | "booking" | "travel" | "discover" | "finance" | "fashion" | "chat" | "chat_conversation" | "sessions";
export type Access = { userId: string; email: string; tier: "admin" | "premium" | "free"; validUntil: string | null; planId: string | null };

const ADMINS = () => [process.env.ADMIN_EMAIL, ...(process.env.ADMIN_EMAILS || "").split(","), "kimberlyrmunyoro@gmail.com"].map((e) => String(e || "").trim().toLowerCase()).filter(Boolean);
export const isAdminEmail = (email?: string | null) => !!email && ADMINS().includes(email.trim().toLowerCase());
/** The paywall only runs when switched on and the database is reachable from the server. */
export const paywallEnabled = () => process.env.PAYWALL_ENABLED !== "false" && !!process.env.SUPABASE_SERVICE_ROLE_KEY && !!process.env.NEXT_PUBLIC_SUPABASE_URL;

let limitsCache: { at: number; rows: Record<string, any> } | null = null;
export async function limits(): Promise<Record<string, { label: string; free_quota: number; premium_quota: number | null; period: "day" | "month" | "conversation" | "rolling24" }>> {
  if (limitsCache && Date.now() - limitsCache.at < 60000) return limitsCache.rows;
  const { data, error } = await db().from("feature_limits").select("*");
  if (error) throw new Error(error.message);
  const rows = Object.fromEntries((data || []).map((r: any) => [r.feature, r]));
  limitsCache = { at: Date.now(), rows };
  return rows;
}

export async function accessFor(user: { id: string; email: string }): Promise<Access> {
  if (isAdminEmail(user.email)) return { userId: user.id, email: user.email, tier: "admin", validUntil: null, planId: "admin" };
  const now = new Date().toISOString();
  const { data } = await db().from("entitlements").select("plan_id, valid_until").eq("user_id", user.id).eq("status", "active").or(`valid_until.is.null,valid_until.gt.${now}`).order("valid_until", { ascending: false, nullsFirst: true }).limit(1);
  const e = data?.[0];
  return e ? { userId: user.id, email: user.email, tier: "premium", validUntil: e.valid_until, planId: e.plan_id } : { userId: user.id, email: user.email, tier: "free", validUntil: null, planId: null };
}

/** The counting period: a 24-hour window from when the limit is reached ("rolling"), a month, a UTC day, or one conversation. */
export function periodKey(period: string, conversationId?: string) {
  const d = new Date().toISOString();
  return period === "rolling24" ? "rolling" : period === "month" ? d.slice(0, 7) : period === "day" ? d.slice(0, 10) : `chat:${String(conversationId || "none").slice(0, 80)}`;
}

export type Gate = { response?: Response; access?: Access; release: () => Promise<void>; usage?: { used: number; limit: number | null; remaining: number | null; period: string; resets_at?: string | null } };

/** Checks and (unless `checkOnly`) uses one unit of a feature for the signed-in user. */
export async function useFeature(req: Request, feature: Feature, opts: { checkOnly?: boolean; conversationId?: string; qty?: number } = {}): Promise<Gate> {
  const none = async () => {};
  if (!paywallEnabled()) return { release: none };
  const user = await userFromRequest(req);
  if (!user) return { release: none, response: Response.json({ ok: false, code: "signin", error: "Please sign in to use this." }, { status: 401 }) };
  let access: Access, lim: any;
  try { access = await accessFor(user); if (access.tier === "admin") return { access, release: none }; lim = (await limits())[feature]; }
  catch { return { release: none, response: Response.json({ ok: false, code: "unavailable", error: "Sebastian couldn't check your plan just now. Please try again in a moment." }, { status: 503 }) }; }
  if (!lim) return { access, release: none };
  const limit: number | null = access.tier === "premium" ? lim.premium_quota : lim.free_quota;
  const key = periodKey(lim.period, opts.conversationId);
  const qty = opts.qty ?? 1;
  const blocked = (used: number, resetsAt?: string | null) => {
    const conv = feature === "chat_conversation";
    const what = lim.label.toLowerCase();
    return Response.json({
      ok: false, code: conv ? "chat_conversation_limit" : "paywall", feature, label: lim.label, plan: access.tier,
      usage: { used, limit, remaining: limit == null ? null : Math.max(0, limit - used), period: lim.period, resets_at: resetsAt || null },
      resets_at: resetsAt || null,
      required_action: conv ? "new_chat" : access.tier === "premium" ? "fair_use" : "upgrade", entitlement_status: "locked",
      error: conv ? "This conversation has reached its length limit. Start a new chat to continue."
        : access.tier === "premium" ? `You've reached today's fair-use limit for ${what}. Please come back tomorrow.`
        : `You've reached today's limit for ${what}. Please come back tomorrow, or switch to Premium to unlock everything.`,
    }, { status: 402 });
  };
  if (opts.checkOnly) {
    if (limit == null) return { access, release: none };
    const { data } = await db().from("feature_usage").select("used, locked_until").eq("user_id", user.id).eq("feature", feature).eq("period_key", key).maybeSingle();
    const lockedUntil = data?.locked_until && Date.parse(data.locked_until) > Date.now() ? data.locked_until : null;
    const used = data?.locked_until && !lockedUntil ? 0 : data?.used || 0; // a lock that has passed means a fresh allowance
    if (lockedUntil || (lim.period !== "rolling24" && used >= limit)) return { access, release: none, response: blocked(used, lockedUntil) };
    return { access, release: none, usage: { used, limit, remaining: Math.max(0, limit - used), period: lim.period, resets_at: null } };
  }
  const { data, error } = await db().rpc("consume_feature", { p_user: user.id, p_feature: feature, p_period: key, p_limit: limit, p_qty: qty });
  if (error) return { release: none, response: Response.json({ ok: false, code: "unavailable", error: "Sebastian couldn't check your plan just now. Please try again in a moment." }, { status: 503 }) };
  const row = Array.isArray(data) ? data[0] : data;
  if (!row?.allowed) return { access, release: none, response: blocked(row?.used ?? limit ?? 0, row?.locked_until) };
  return {
    access, usage: { used: row.used, limit, remaining: limit == null ? null : limit - row.used, period: lim.period, resets_at: row.locked_until || null },
    release: async () => { await db().rpc("release_feature", { p_user: user.id, p_feature: feature, p_period: key, p_qty: qty }); },
  };
}

/** Wraps a route handler: uses the feature, runs the handler, and gives the usage back if it failed. */
export function gated(feature: Feature, handler: (req: Request, ctx: any) => Promise<Response>, opts: { checkOnly?: boolean } = {}) {
  return async (req: Request, ctx: any) => {
    const gate = await useFeature(req, feature, opts);
    if (gate.response) return gate.response;
    try {
      const res = await handler(req, ctx);
      if (res.status >= 500 || res.status === 429) await gate.release();
      return res;
    } catch (e) { await gate.release(); throw e; }
  };
}

/** Grants (or extends) premium after a verified payment. Recording the payment first makes this idempotent. */
export async function grantFromPayment(p: { userId: string; provider: "paynow" | "paypal"; providerRef: string; ref: string; planId: string; amount: number; currency: string; metadata?: any }) {
  const c = db();
  const { data: plan } = await c.from("billing_plans").select("*").eq("id", p.planId).maybeSingle();
  if (!plan) throw new Error("Unknown plan.");
  if (p.amount + 0.001 < Number(plan.price) || p.currency !== plan.currency) throw new Error("The amount or currency doesn't match the plan.");
  const { data: pay, error } = await c.from("payments").insert({ user_id: p.userId, provider: p.provider, provider_ref: p.providerRef, ref: p.ref, plan_id: p.planId, amount: p.amount, currency: p.currency, status: "paid", metadata: p.metadata || {} }).select("id").single();
  if (error) {
    // Already recorded (a second check of the same payment): don't grant again, just report the entitlement.
    if (/duplicate|unique/i.test(error.message)) { const { data: e } = await c.from("entitlements").select("valid_until").eq("user_id", p.userId).eq("status", "active").order("created_at", { ascending: false }).limit(1); return { granted: false, validUntil: e?.[0]?.valid_until ?? null }; }
    throw new Error(error.message);
  }
  // Extend from the later of now and the current expiry, so renewing early never loses days.
  const { data: cur } = await c.from("entitlements").select("valid_until").eq("user_id", p.userId).eq("status", "active").not("valid_until", "is", null).order("valid_until", { ascending: false }).limit(1);
  const from = Math.max(Date.now(), cur?.[0]?.valid_until ? Date.parse(cur[0].valid_until) : 0);
  const validUntil = plan.period_days ? new Date(from + plan.period_days * 86400000).toISOString() : null;
  await c.from("entitlements").insert({ user_id: p.userId, plan_id: p.planId, status: "active", valid_from: new Date().toISOString(), valid_until: validUntil, source: p.provider, payment_id: pay.id });
  return { granted: true, validUntil };
}
