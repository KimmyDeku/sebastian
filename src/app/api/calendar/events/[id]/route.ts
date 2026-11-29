import { withUser, body } from "@/lib/calendar/server/http";
import { updateEvent, deleteEvent, CalError } from "@/lib/calendar/server/service";
import { EventPatch } from "@/lib/calendar/types";
export const runtime = "nodejs";
export const maxDuration = 45;

export const PATCH = (req: Request, { params }: { params: { id: string } }) => withUser(req, async (uid) => updateEvent(uid, params.id, EventPatch.parse(await body(req)), "user"));
export const DELETE = (req: Request, { params }: { params: { id: string } }) => withUser(req, async (uid) => {
  const v = Number(new URL(req.url).searchParams.get("version"));
  if (!v) throw new CalError("version is required.", 400);
  await deleteEvent(uid, params.id, v, "user");
  return {};
});
