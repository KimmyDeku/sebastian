import { ZodError } from "zod";
import { userFromRequest } from "@/lib/server/notify";
import { ConciergeError } from "./store";
import { ProviderError } from "../duffel";

/** Signed-in owner only; clear errors; no internals leaked. */
export async function withOwner(req: Request, fn: (uid: string) => Promise<any>) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return Response.json({ ok: false, error: "Concierge needs SUPABASE_SERVICE_ROLE_KEY on the server." }, { status: 503 });
  const user = await userFromRequest(req);
  if (!user) return Response.json({ ok: false, error: "Please sign in again." }, { status: 401 });
  try { const r = await fn(user.id); return r instanceof Response ? r : Response.json({ ok: true, ...r }); }
  catch (e: any) {
    if (e instanceof ZodError) return Response.json({ ok: false, code: "invalid", error: e.issues.map((i) => i.message).join(" "), issues: e.issues.map((i) => ({ path: i.path.join("."), message: i.message })) }, { status: 400 });
    if (e instanceof ConciergeError) return Response.json({ ok: false, code: e.code, error: e.message }, { status: e.status });
    if (e instanceof ProviderError) return Response.json({ ok: false, code: e.code, error: e.message }, { status: e.code === "not_configured" ? 503 : 502 });
    console.error("concierge", e?.message);
    return Response.json({ ok: false, error: "Something went wrong. Please try again." }, { status: 500 });
  }
}
