import { db } from "@/lib/server/push";
import { adminOnly } from "@/lib/server/admin";
export const runtime = "nodejs";

/** Figures for the admin overview: users, premium, revenue, feedback, recent payments and feedback. */
export const GET = adminOnly(async () => {
  const c = db(), now = new Date().toISOString();
  const [users, premium, pays, fb, recentPays, recentFb, limits, plans, activity] = await Promise.all([
    c.auth.admin.listUsers({ page: 1, perPage: 1 }),
    c.from("entitlements").select("user_id", { count: "exact", head: true }).eq("status", "active").or(`valid_until.is.null,valid_until.gt.${now}`),
    c.from("payments").select("amount, currency, confirmed_at").eq("status", "paid"),
    c.from("user_feedback").select("rating"),
    c.from("payments").select("confirmed_at, provider, amount, currency, ref, user_id").order("confirmed_at", { ascending: false }).limit(15),
    c.from("user_feedback").select("id, email, rating, liked, disliked, helped, not_helped, improve, page, created_at").order("created_at", { ascending: false }).limit(50),
    c.from("feature_limits").select("*").order("feature"),
    c.from("billing_plans").select("*").order("sort"),
    c.rpc("activity_summary", { p_days: 30 }),
  ]);
  const { data: security } = await c.from("security_events").select("id, created_at, email, category, severity, action, route, reasons, excerpt, emailed").order("created_at", { ascending: false }).limit(60);
  const ratings = (fb.data || []).map((r: any) => r.rating);
  const month = now.slice(0, 7);
  return Response.json({
    ok: true,
    users: (users.data as any)?.total ?? (users.data?.users?.length || 0),
    premium: premium.count || 0,
    revenue: { total: (pays.data || []).reduce((n: number, p: any) => n + Number(p.amount), 0), thisMonth: (pays.data || []).filter((p: any) => p.confirmed_at.startsWith(month)).reduce((n: number, p: any) => n + Number(p.amount), 0), payments: (pays.data || []).length },
    feedback: { count: ratings.length, average: ratings.length ? Math.round((ratings.reduce((a: number, b: number) => a + b, 0) / ratings.length) * 10) / 10 : null, distribution: [1, 2, 3, 4, 5].map((s) => ratings.filter((r: number) => r === s).length) },
    activity: activity.error ? null : activity.data,
    security: security || null,
    recentPayments: recentPays.data || [], recentFeedback: recentFb.data || [], limits: limits.data || [], plans: plans.data || [],
  }, { headers: { "cache-control": "no-store" } });
});
