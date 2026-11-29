import { withUser, body } from "@/lib/calendar/server/http";
import { listEvents, createEvent, CalError } from "@/lib/calendar/server/service";
import { EventInput } from "@/lib/calendar/types";
export const runtime = "nodejs";
export const maxDuration = 45;

export const GET = (req: Request) => withUser(req, async (uid) => {
  const u = new URL(req.url); const from = u.searchParams.get("from"), to = u.searchParams.get("to");
  if (!from || !to || isNaN(Date.parse(from)) || isNaN(Date.parse(to))) throw new CalError("from and to are required dates.", 400);
  if (Date.parse(to) - Date.parse(from) > 100 * 86400000) throw new CalError("Ask for at most 100 days at a time.", 400);
  return { events: await listEvents(uid, from, to) };
});
export const POST = (req: Request) => withUser(req, async (uid) => createEvent(uid, EventInput.parse(await body(req)), "user"));
