import { z } from "zod";
import { withOwner } from "@/lib/concierge/server/http";
import { ownedSession } from "@/lib/concierge/server/store";
import { selectOffer } from "@/lib/concierge/server/booking";
import { snapshot } from "@/lib/concierge/server/runner";
export const runtime = "nodejs";
export const maxDuration = 30;
export async function POST(req: Request, { params }: { params: { ref: string } }) {
  const body = await req.json().catch(() => ({}));
  return withOwner(req, async (uid) => {
    const b = z.object({ offer_id: z.string().uuid(), passengers: z.array(z.any()).max(9).optional() }).parse(body);
    const r = await selectOffer(await ownedSession(uid, params.ref), b.offer_id, b.passengers);
    return { checkout: r.checkout, changes: r.changes, passenger_ids: (r as any).passenger_ids, ...(await snapshot(uid, params.ref)) };
  });
}
