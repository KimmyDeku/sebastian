import { z } from "zod";
import { withOwner } from "@/lib/concierge/server/http";
import { ownedSession } from "@/lib/concierge/server/store";
import { approve, reject } from "@/lib/concierge/server/booking";
import { snapshot } from "@/lib/concierge/server/runner";
export const runtime = "nodejs";
/** Approve or decline exactly one action snapshot. */
export async function POST(req: Request, { params }: { params: { ref: string; id: string } }) {
  const body = await req.json().catch(() => ({}));
  return withOwner(req, async (uid) => {
    const b = z.object({ decision: z.enum(["approve", "reject"]), reason: z.string().max(300).optional() }).parse(body);
    const s = await ownedSession(uid, params.ref);
    if (b.decision === "approve") await approve(s, params.id, uid); else await reject(s, params.id, uid, b.reason);
    return snapshot(uid, params.ref);
  });
}
