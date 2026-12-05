import { z } from "zod";
import { withOwner } from "@/lib/concierge/server/http";
import { ownedSession } from "@/lib/concierge/server/store";
import { browseAnswer } from "@/lib/concierge/browser/agent";
import { snapshot } from "@/lib/concierge/server/runner";
export const runtime = "nodejs";
/** The user's answer to Sebastian's question in a live session. */
export async function POST(req: Request, { params }: { params: { ref: string } }) {
  const body = await req.json().catch(() => ({}));
  return withOwner(req, async (uid) => { await browseAnswer(await ownedSession(uid, params.ref), z.object({ answer: z.string().trim().min(1).max(500) }).parse(body).answer); return snapshot(uid, params.ref); });
}
