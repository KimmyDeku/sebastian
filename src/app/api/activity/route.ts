import { db } from "@/lib/server/push";
import { userFromRequest } from "@/lib/server/notify";
export const runtime = "nodejs";

/** Records that a signed-in user used Sebastian today (country from Vercel's header; never GPS). */
export async function POST(req: Request) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return Response.json({ ok: false }, { status: 503 });
  const user = await userFromRequest(req);
  if (!user) return Response.json({ ok: false }, { status: 401 });
  const country = (req.headers.get("x-vercel-ip-country") || "").slice(0, 2);
  await db().rpc("record_activity", { p_user: user.id, p_country: /^[A-Za-z]{2}$/.test(country) ? country : null });
  return Response.json({ ok: true });
}
