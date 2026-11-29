import { z } from "zod";
import { db } from "@/lib/server/push";
import { adminOnly, adminAudit } from "@/lib/server/admin";
export const runtime = "nodejs";

/** Grant Premium for some days, or remove it (for example after a refund). */
export const POST = adminOnly(async (req) => {
  const b = z.object({ user_id: z.string().uuid(), action: z.enum(["grant", "revoke"]), days: z.number().int().min(1).max(3650).optional(), note: z.string().max(200).optional() }).parse(await req.json());
  const c = db();
  if (b.action === "grant") {
    await c.from("entitlements").insert({ user_id: b.user_id, plan_id: "premium", source: "admin", valid_until: new Date(Date.now() + (b.days || 30) * 86400000).toISOString(), note: b.note || "Granted by admin" });
  } else {
    await c.from("entitlements").update({ status: "revoked" }).eq("user_id", b.user_id).eq("status", "active");
  }
  await adminAudit(`premium_${b.action}`, b.user_id, { days: b.days, note: b.note });
  return Response.json({ ok: true });
});
