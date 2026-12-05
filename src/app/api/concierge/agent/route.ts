import { z } from "zod";
import { useFeature } from "@/lib/server/paywall";
import { withOwner } from "@/lib/concierge/server/http";
import { startBrowse } from "@/lib/concierge/browser/agent";
import { runtimeKind } from "@/lib/concierge/browser/runtime";
import { db } from "@/lib/server/push";
import { ConciergeError } from "@/lib/concierge/server/store";
export const runtime = "nodejs";

const Body = z.object({ goal: z.string().trim().min(4).max(600), profile: z.object({ name: z.string().max(120).optional(), email: z.string().max(160).optional(), phone: z.string().max(40).optional(), city: z.string().max(80).optional(), timezone: z.string().max(60).optional() }).default({}) });

/** Starts a live browser session for something the user asked Sebastian to do. */
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  return withOwner(req, async (uid) => {
    const b = Body.parse(body);
    if (runtimeKind() === "none") throw new ConciergeError("The live browser isn't connected yet.", 503, "browser_not_configured");
    const { count } = await db().from("concierge_sessions").select("id", { count: "exact", head: true }).eq("user_id", uid).eq("service_type", "browse").in("state", ["created", "executing", "approved", "completing"]);
    if ((count || 0) >= 2) throw new ConciergeError("You already have two live sessions running. Finish or stop one first.", 429, "too_many");
    const gate = await useFeature(req, "sessions");
    if (gate.response) return gate.response;
    const s = await startBrowse(uid, b.goal, b.profile);
    return { ref: s.public_session_ref };
  });
}
