import { withOwner } from "@/lib/concierge/server/http";
import { advance, snapshot } from "@/lib/concierge/server/runner";
export const runtime = "nodejs";
export const maxDuration = 60;
/** Runs one bounded step (search, refresh, order or verify) and returns the updated session. */
export const POST = (req: Request, { params }: { params: { ref: string } }) => withOwner(req, async (uid) => { await advance(uid, params.ref); return snapshot(uid, params.ref); });
