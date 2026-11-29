import { userFromRequest } from "@/lib/server/notify";
import { db } from "@/lib/server/push";
import { accessFor, limits, periodKey, paywallEnabled } from "@/lib/server/paywall";
export const runtime = "nodejs";

/** The signed-in user's plan and usage, for the paywall and Settings (CLAUDE.md 20.4). */
export async function GET(req: Request) {
  if (!paywallEnabled()) return Response.json({ ok: true, enabled: false, tier: "free", usage: [] });
  const user = await userFromRequest(req);
  if (!user) return Response.json({ ok: false, error: "Please sign in." }, { status: 401 });
  try {
    const [access, lim] = await Promise.all([accessFor(user), limits()]);
    const keys = Object.entries(lim).filter(([f]) => f !== "chat_conversation").map(([f, l]) => ({ f, l, key: periodKey(l.period) }));
    const { data } = await db().from("feature_usage").select("feature, period_key, used, locked_until").eq("user_id", user.id).in("period_key", Array.from(new Set(keys.map((k) => k.key))));
    const usage = keys.map(({ f, l, key }) => {
      const row: any = (data || []).find((r: any) => r.feature === f && r.period_key === key);
      const lockedUntil = row?.locked_until && Date.parse(row.locked_until) > Date.now() ? row.locked_until : null;
      const used = row?.locked_until && !lockedUntil ? 0 : row?.used || 0; // the 24 hours have passed: a fresh allowance
      const limit = access.tier === "admin" ? null : access.tier === "premium" ? l.premium_quota : l.free_quota;
      return { feature: f, label: l.label, used, limit, remaining: limit == null ? null : Math.max(0, limit - used), period: l.period, resets_at: lockedUntil };
    });
    return Response.json({ ok: true, enabled: true, tier: access.tier, validUntil: access.validUntil, usage });
  } catch { return Response.json({ ok: false, error: "Couldn't load your plan just now." }, { status: 503 }); }
}
