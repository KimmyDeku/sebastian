import { z } from "zod";
import { withUser, body } from "@/lib/calendar/server/http";
import { rejectProposal } from "@/lib/calendar/server/service";
export const runtime = "nodejs";
export const POST = (req: Request) => withUser(req, async (uid) => { await rejectProposal(uid, z.object({ proposal_id: z.string().uuid() }).parse(await body(req)).proposal_id); return {}; });
