import { z } from "zod";
import { db } from "@/lib/server/push";
import { userFromRequest } from "@/lib/server/notify";
export const runtime = "nodejs";

const text = z.string().trim().max(1000).optional().transform((v) => (v ? v : null));
const Feedback = z.object({ rating: z.number().int().min(1).max(5), liked: text, disliked: text, helped: text, not_helped: text, improve: text, page: z.string().max(100).optional() });

/** Saves a user's feedback to Supabase (signed-in users; at most 5 a day). */
export async function POST(req: Request) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return Response.json({ ok: false, error: "Feedback isn't set up on the server yet." }, { status: 503 });
  const user = await userFromRequest(req);
  if (!user) return Response.json({ ok: false, error: "Please sign in to send feedback." }, { status: 401 });
  const parsed = Feedback.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return Response.json({ ok: false, error: "Please choose a star rating." }, { status: 400 });
  const c = db();
  const { count } = await c.from("user_feedback").select("id", { count: "exact", head: true }).eq("user_id", user.id).gte("created_at", new Date(Date.now() - 86400000).toISOString());
  if ((count || 0) >= 5) return Response.json({ ok: false, error: "Thank you, we've already received your feedback today." }, { status: 429 });
  const { error } = await c.from("user_feedback").insert({ user_id: user.id, email: user.email, ...parsed.data });
  if (error) return Response.json({ ok: false, error: "Your feedback couldn't be saved. Please try again." }, { status: 500 });
  return Response.json({ ok: true });
}
