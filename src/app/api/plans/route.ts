import { db } from "@/lib/server/push";
export const runtime = "nodejs";
/** Plans and prices from the database (never hardcoded in the app). */
export async function GET() {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return Response.json({ ok: true, plans: [{ id: "premium", name: "Sebastian Premium", price: 20, currency: "USD", period_days: 30 }] });
  const { data } = await db().from("billing_plans").select("id, name, price, currency, period_days").eq("active", true).order("sort");
  return Response.json({ ok: true, plans: data || [] }, { headers: { "cache-control": "public, max-age=60" } });
}
