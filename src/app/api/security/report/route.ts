import { timingSafeEqual, createHash } from "crypto";
import { userFromRequest } from "@/lib/server/notify";
import { recordIncident, internalSecret } from "@/lib/security/report";
export const runtime = "nodejs";

/** Internal: the AI gateway (middleware) reports incidents here. Requires the shared internal secret. */
export async function POST(req: Request) {
  const want = internalSecret(), got = req.headers.get("x-sebastian-guard") || "";
  const h = (s: string) => createHash("sha256").update(s).digest();
  if (!want || !timingSafeEqual(h(got), h(want)) || !process.env.SUPABASE_SERVICE_ROLE_KEY) return new Response("Not found", { status: 404 });
  const b = await req.json().catch(() => ({}));
  const user = await userFromRequest(req).catch(() => null);
  const r = await recordIncident({ user_id: user?.id, email: user?.email, category: String(b.category || "unknown").slice(0, 40), severity: ["medium", "high", "critical"].includes(b.severity) ? b.severity : "high", action: b.action === "supported" ? "supported" : "refused", route: String(b.route || "").slice(0, 80), reasons: Array.isArray(b.reasons) ? b.reasons.slice(0, 5).map(String) : [], excerpt: String(b.excerpt || ""), ip: (req.headers.get("x-forwarded-for") || "").split(",")[0] });
  return Response.json({ ok: true, ...r });
}
