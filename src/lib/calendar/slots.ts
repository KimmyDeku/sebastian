// Candidate slots and scoring (CLAUDE.md section 9). Pure and deterministic.
import type { CalEvent, Prefs } from "./types";
import { ms, MIN } from "./types";
import { interval } from "./conflicts";

export type SlotRequest = {
  durationMinutes: number; from: string; to: string; deadline?: string | null; bufferMinutes?: number;
  preferredHours?: [string, string] | null; ignoreEventIds?: string[]; allowOutsideHours?: boolean; now?: string;
};
export type Slot = { start: string; end: string; score: number; reasons: string[] };

/** Wall-clock minutes since midnight of a UTC instant, in the user's timezone. */
function localParts(t: number, tz: string) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: tz, hourCycle: "h23", weekday: "short", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(new Date(t)).map((x) => [x.type, x.value]));
  const wd = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.weekday);
  return { minutes: Number(p.hour) * 60 + Number(p.minute), weekday: wd, date: `${p.year}-${p.month}-${p.day}` };
}
const toMin = (hhmm: string) => { const [h, m] = hhmm.split(":").map(Number); return h * 60 + m; };

/** Ranked free slots that satisfy every hard constraint (9.1 to 9.4). */
export function findSlots(req: SlotRequest, events: CalEvent[], prefs: Prefs, limit = 5): Slot[] {
  const step = 15 * MIN, dur = req.durationMinutes * MIN, buf = (req.bufferMinutes ?? prefs.default_buffer_minutes) * MIN;
  const now = req.now ? ms(req.now) : Date.now();
  let t = Math.max(ms(req.from), now + prefs.min_notice_minutes * MIN);
  t = Math.ceil(t / step) * step;
  const end = Math.min(ms(req.to), req.deadline ? ms(req.deadline) : Infinity);
  const busy = events.filter((e) => e.status !== "cancelled" && !e.deleted_at && !(req.ignoreEventIds || []).includes(e.id)).map((e) => ({ e, iv: interval(e, true) }));
  const ws = toMin(prefs.work_start), we = toMin(prefs.work_end);
  const ls = prefs.lunch_start ? toMin(prefs.lunch_start) : null, le = prefs.lunch_end ? toMin(prefs.lunch_end) : null;
  const [ps, pe] = req.preferredHours ? req.preferredHours.map(toMin) : [ws, we];
  const out: Slot[] = [];
  for (let guard = 0; t + dur <= end && guard < 4000; t += step, guard++) {
    const s = t, e = t + dur;
    const a = localParts(s, prefs.timezone), b = localParts(e - 1, prefs.timezone);
    // Hard constraints (9.3)
    if (!req.allowOutsideHours) {
      if (!prefs.working_days.includes(a.weekday) || a.date !== b.date) continue;
      if (a.minutes < ws || b.minutes + 1 > we) continue;
    }
    // A suggested slot must not overlap anything already planned (with buffers), fixed or not.
    if (busy.some(({ iv }) => s - buf < iv[1] && iv[0] < e + buf)) continue;
    // Soft constraints (9.4)
    const reasons: string[] = ["No conflicts"]; let score = 100;
    if (ls != null && le != null && a.minutes < le && b.minutes + 1 > ls) { score -= 30; reasons.push("Overlaps lunch"); }
    if (a.minutes >= ps && b.minutes + 1 <= pe) { score += 15; reasons.push("Within your preferred hours"); }
    const dayEvents = busy.filter(({ iv }) => localParts(iv[0], prefs.timezone).date === a.date);
    const nearest = Math.min(...dayEvents.map(({ iv }) => Math.min(Math.abs(s - iv[1]), Math.abs(iv[0] - e))), Infinity);
    if (nearest !== Infinity && nearest <= 30 * MIN && nearest >= buf) { score += 8; reasons.push("Keeps your day compact"); }
    if (dayEvents.length >= 6) { score -= 10; reasons.push("A busy day"); }
    if (req.deadline) { const slack = (ms(req.deadline) - e) / 3600000; if (slack < 24) { score += 5; reasons.push("Finishes before the deadline"); } }
    score -= Math.min(20, Math.max(0, (s - now) / 86400000) * 2); // sooner is slightly better
    out.push({ start: new Date(s).toISOString(), end: new Date(e).toISOString(), score: Math.round(score), reasons });
  }
  // Best first, keeping some variety (no two suggestions within an hour of each other).
  const ranked: Slot[] = [];
  for (const sl of out.sort((x, y) => y.score - x.score || ms(x.start) - ms(y.start))) {
    if (ranked.every((r) => Math.abs(ms(r.start) - ms(sl.start)) >= 60 * MIN)) ranked.push(sl);
    if (ranked.length >= limit) break;
  }
  return ranked;
}
