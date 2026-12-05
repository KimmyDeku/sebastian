// Shared route helpers: sign-in check, input validation and clear errors.
import { ZodError } from "zod";
import { userFromRequest } from "@/lib/server/notify";
import { CalError } from "./service";

export async function withUser(req: Request, fn: (uid: string, email: string) => Promise<any>) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return Response.json({ ok: false, error: "The calendar needs SUPABASE_SERVICE_ROLE_KEY on the server." }, { status: 503 });
  const user = await userFromRequest(req);
  if (!user) return Response.json({ ok: false, code: "signin", error: "Please sign in again." }, { status: 401 });
  try { const r = await fn(user.id, user.email); return r instanceof Response ? r : Response.json({ ok: true, ...r }); }
  catch (e: any) {
    if (e instanceof ZodError) return Response.json({ ok: false, error: e.issues.map((i) => `${i.path.join(".") || "input"}: ${i.message}`).join("; "), code: "invalid" }, { status: 400 });
    if (e instanceof CalError) return Response.json({ ok: false, error: e.message, code: e.code }, { status: e.status });
    console.error("calendar route error", e?.message);
    return Response.json({ ok: false, error: "Something went wrong with the calendar. Please try again." }, { status: 500 });
  }
}
export const body = async (req: Request) => req.json().catch(() => ({}));
