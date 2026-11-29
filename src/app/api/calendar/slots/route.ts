import { z } from "zod";
import { withUser, body } from "@/lib/calendar/server/http";
import { listEvents, getPrefs } from "@/lib/calendar/server/service";
import { findSlots } from "@/lib/calendar/slots";
export const runtime = "nodejs";
const Req = z.object({ duration_minutes: z.number().int().min(5).max(720), from: z.string(), to: z.string(), deadline: z.string().nullable().optional(), ignore_event_ids: z.array(z.string()).max(5).optional(), buffer_minutes: z.number().int().min(0).max(240).optional(), allow_outside_hours: z.boolean().optional() });
/** Ranked free times, with the reasons for each (calendar_find_slots). */
export const POST = (req: Request) => withUser(req, async (uid) => {
  const r = Req.parse(await body(req));
  const [prefs, events] = await Promise.all([getPrefs(uid), listEvents(uid, new Date(Date.parse(r.from) - 86400000).toISOString(), new Date(Math.min(Date.parse(r.to), Date.parse(r.from) + 60 * 86400000) + 86400000).toISOString())]);
  return { slots: findSlots({ durationMinutes: r.duration_minutes, from: r.from, to: r.to, deadline: r.deadline, ignoreEventIds: r.ignore_event_ids, bufferMinutes: r.buffer_minutes, allowOutsideHours: r.allow_outside_hours }, events, prefs, 6) };
});
