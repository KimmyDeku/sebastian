import { z } from "zod";
import { withOwner } from "@/lib/concierge/server/http";
import { ownedSession } from "@/lib/concierge/server/store";
import { selectHotel } from "@/lib/concierge/server/booking";
import { snapshot } from "@/lib/concierge/server/runner";
export const runtime = "nodejs";
export async function POST(req: Request, { params }: { params: { ref: string } }) {
  const body = await req.json().catch(() => ({}));
  return withOwner(req, async (uid) => { await selectHotel(await ownedSession(uid, params.ref), z.object({ hotel_id: z.string().uuid() }).parse(body).hotel_id); return snapshot(uid, params.ref); });
}
