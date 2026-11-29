import { db } from "@/lib/server/push";
import { adminOnly } from "@/lib/server/admin";
export const runtime = "nodejs";

/** Find a user by email, with their plan and today's usage. */
export const GET = adminOnly(async (req) => {
  const q = (new URL(req.url).searchParams.get("email") || "").trim().toLowerCase();
  if (!q.includes("@")) return Response.json({ ok: false, error: "Enter a full email address." }, { status: 400 });
  const c = db(); let user: any = null;
  for (let page = 1; page <= 20 && !user; page++) {
    const { data } = await c.auth.admin.listUsers({ page, perPage: 500 });
    user = data?.users?.find((u: any) => (u.email || "").toLowerCase() === q) || null;
    if (!data?.users?.length || data.users.length < 500) break;
  }
  if (!user) return Response.json({ ok: true, user: null });
  const [ents, usage, pays] = await Promise.all([
    c.from("entitlements").select("plan_id, status, valid_until, source, created_at, note").eq("user_id", user.id).order("created_at", { ascending: false }).limit(10),
    c.from("feature_usage").select("feature, period_key, used, locked_until").eq("user_id", user.id).eq("period_key", "rolling"),
    c.from("payments").select("confirmed_at, provider, amount, currency, ref").eq("user_id", user.id).order("confirmed_at", { ascending: false }).limit(10),
  ]);
  return Response.json({ ok: true, user: { id: user.id, email: user.email, created_at: user.created_at, last_sign_in_at: user.last_sign_in_at }, entitlements: ents.data || [], usage: usage.data || [], payments: pays.data || [] });
});
