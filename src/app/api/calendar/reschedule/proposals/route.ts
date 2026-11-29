import { z } from "zod";
import { withUser, body } from "@/lib/calendar/server/http";
import { createProposal } from "@/lib/calendar/server/service";
export const runtime = "nodejs";
export const POST = (req: Request) => withUser(req, async (uid) => {
  const p = z.object({ event_id: z.string().uuid(), start: z.string().refine((s) => !isNaN(Date.parse(s))), reason: z.string().max(200).optional() }).parse(await body(req));
  return { proposal: await createProposal(uid, p.event_id, new Date(p.start).toISOString(), p.reason) };
});
