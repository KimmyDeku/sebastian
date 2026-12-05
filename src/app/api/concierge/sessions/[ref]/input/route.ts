import { z } from "zod";
import { withOwner } from "@/lib/concierge/server/http";
import { ownedSession } from "@/lib/concierge/server/store";
import { browseInput } from "@/lib/concierge/browser/agent";
export const runtime = "nodejs";
export const maxDuration = 30;
const Input = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("click"), x: z.number().min(0).max(1), y: z.number().min(0).max(1) }),
  z.object({ kind: z.literal("type"), text: z.string().max(200) }),
  z.object({ kind: z.literal("key"), key: z.string().max(20) }),
  z.object({ kind: z.literal("scroll"), dy: z.number().min(-1500).max(1500) }),
]);
/** While the user has control (local browser): their own clicks and typing. Never logged or saved. */
export async function POST(req: Request, { params }: { params: { ref: string } }) {
  const body = await req.json().catch(() => ({}));
  return withOwner(req, async (uid) => { await browseInput(await ownedSession(uid, params.ref), Input.parse(body) as any); return {}; });
}
