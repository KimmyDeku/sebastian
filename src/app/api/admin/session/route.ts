import { credentialsMatch, makeSession, cookieHeader, sessionMaxAge, ipHash, lockedOut, recordAttempt, adminAudit, adminConfigured, isAdminRequest } from "@/lib/server/admin";
export const runtime = "nodejs";
const same = { ok: false, error: "Those details aren't right." };

/** Admin sign-in. Generic answers only; repeated failures lock the connection out for 15 minutes. */
export async function POST(req: Request) {
  if (!adminConfigured() || !process.env.SUPABASE_SERVICE_ROLE_KEY) return new Response("Not found", { status: 404 });
  const h = ipHash(req);
  if (await lockedOut(h)) return Response.json({ ok: false, error: "Too many attempts. Please wait 15 minutes and try again." }, { status: 429 });
  const b = await req.json().catch(() => ({}));
  const ok = credentialsMatch(String(b.email || ""), String(b.password || ""));
  await recordAttempt(h, ok);
  if (!ok) { await new Promise((r) => setTimeout(r, 700)); return Response.json(same, { status: 401 }); }
  await adminAudit("admin_signed_in");
  return new Response(JSON.stringify({ ok: true }), { headers: { "content-type": "application/json", "set-cookie": cookieHeader(makeSession(), sessionMaxAge), "cache-control": "no-store" } });
}
export async function GET(req: Request) { return Response.json({ ok: isAdminRequest(req) }, { headers: { "cache-control": "no-store" } }); }
export async function DELETE() { return new Response(JSON.stringify({ ok: true }), { headers: { "content-type": "application/json", "set-cookie": cookieHeader("", 0) } }); }
