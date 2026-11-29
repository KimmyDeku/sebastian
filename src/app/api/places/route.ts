import { gated } from "@/lib/server/paywall";
import { searchPlaces } from "@/lib/server/places";
export const runtime = "nodejs";
async function handlePOST(req: Request) {
  try {
    const r = await searchPlaces(await req.json());
    if (!r.results.length) return Response.json({ ok: false, code: "empty", error: `Nothing matched near ${r.where}. Try a wider area or another category.`, ...r }, { status: 404 });
    return Response.json({ ok: true, ...r });
  } catch (e: any) { return Response.json({ ok: false, error: String(e?.message || e) }, { status: 502 }); }
}

// Paywall: uses one free allowance (CLAUDE.md 22). Admins and premium users go straight through.
export const POST = gated("discover", handlePOST);
