import { z } from "zod";
import { withUser, body } from "@/lib/calendar/server/http";
import { approveProposal } from "@/lib/calendar/server/service";
export const runtime = "nodejs";
export const maxDuration = 45;
export const POST = (req: Request) => withUser(req, async (uid) => approveProposal(uid, z.object({ proposal_id: z.string().uuid() }).parse(await body(req)).proposal_id));
