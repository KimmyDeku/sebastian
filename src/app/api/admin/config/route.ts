import { z } from "zod";
import { db } from "@/lib/server/push";
import { adminOnly, adminAudit } from "@/lib/server/admin";
export const runtime = "nodejs";

/** Change the Premium price and the free/premium allowances (applies within a minute). */
export const PATCH = adminOnly(async (req) => {
  const b = z.object({
    plan: z.object({ id: z.string(), price: z.number().min(0.5).max(10000), period_days: z.number().int().min(1).max(3650).nullable() }).optional(),
    limits: z.array(z.object({ feature: z.string(), free_quota: z.number().int().min(0).max(100000), premium_quota: z.number().int().min(0).max(1000000).nullable() })).max(20).optional(),
  }).parse(await req.json());
  const c = db();
  if (b.plan) { await c.from("billing_plans").update({ price: b.plan.price, period_days: b.plan.period_days, updated_at: new Date().toISOString() }).eq("id", b.plan.id); await adminAudit("plan_updated", b.plan.id, b.plan); }
  for (const l of b.limits || []) await c.from("feature_limits").update({ free_quota: l.free_quota, premium_quota: l.premium_quota, updated_at: new Date().toISOString() }).eq("feature", l.feature);
  if (b.limits?.length) await adminAudit("limits_updated", null, { limits: b.limits });
  return Response.json({ ok: true });
});
