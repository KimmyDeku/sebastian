import { z } from "zod";
import { withOwner } from "@/lib/concierge/server/http";
import { control, snapshot } from "@/lib/concierge/server/runner";
export const runtime = "nodejs";
export async function POST(req: Request, { params }: { params: { ref: string } }) {
  const body = await req.json().catch(() => ({}));
  return withOwner(req, async (uid) => { await control(uid, params.ref, z.object({ action: z.enum(["pause", "resume", "stop", "finish", "takeover", "handback"]) }).parse(body).action); return snapshot(uid, params.ref); });
}
