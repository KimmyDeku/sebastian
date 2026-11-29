// Conflict detection (CLAUDE.md section 8). Pure and deterministic.
import type { CalEvent, Prefs } from "./types";
import { ms, MIN } from "./types";

export type Severity = "low" | "medium" | "high" | "critical";
export type Finding = { key: string; type: string; severity: Severity; event_ids: string[]; explanation: string; range: [string, string] };

const active = (e: CalEvent) => e.status !== "cancelled" && !e.deleted_at;
/** All-day events cover whole calendar dates in their own timezone (not 24-hour UTC blocks). */
export function interval(e: CalEvent, withBuffers = false): [number, number] {
  if (e.all_day) return [ms(e.start_at), ms(e.end_at)];
  const b = withBuffers ? e.travel_buffer_before_minutes * MIN : 0, a = withBuffers ? e.travel_buffer_after_minutes * MIN : 0;
  return [ms(e.start_at) - b, ms(e.end_at) + a];
}
export const isFixed = (e: CalEvent) => e.user_locked || e.flexibility === "fixed";
const external = (e: CalEvent) => (e.attendees || []).some((a) => !a.self) || e.organizer_self === false;
const RANK: Record<string, number> = { critical: 4, high: 3, normal: 2, low: 1 };
const label = (e: CalEvent) => (e.availability_only ? "Busy" : e.title);
const fmt = (t: number, tz: string) => new Date(t).toLocaleString("en-GB", { timeZone: tz, weekday: "short", hour: "2-digit", minute: "2-digit" });

/** Severity from event attributes, never from colour (8.3). */
export function classify(a: CalEvent, b: CalEvent, direct: boolean): Severity {
  const both = [a, b];
  if (!direct) return both.some((e) => e.priority === "critical" || e.priority === "high" || external(e)) ? "medium" : "low";
  if (both.every((e) => isFixed(e) && RANK[e.priority] >= 2) || both.every((e) => RANK[e.priority] >= 3)) return "critical";
  if (both.some((e) => RANK[e.priority] >= 3 || external(e) || e.event_type === "travel" || e.deadline_at || e.user_locked)) return "high";
  return "medium";
}
const keyOf = (type: string, ids: string[], s: number, e: number) => `${type}:${[...ids].sort().join(",")}:${s}:${e}`;

/** Sorted sweep (8.5): each event is compared only with those starting before it ends. */
export function detectConflicts(events: CalEvent[], prefs: Prefs): Finding[] {
  const list = events.filter((e) => active(e) && !e.all_day).sort((x, y) => ms(x.start_at) - ms(y.start_at));
  const out: Finding[] = [];
  for (let i = 0; i < list.length; i++) {
    const A = list[i]; const [as, ae] = interval(A, true); const [rs, re] = interval(A);
    for (let j = i + 1; j < list.length; j++) {
      const B = list[j]; const [bs, be] = interval(B, true);
      if (bs >= ae) break;
      if (!(as < be && bs < ae)) continue;
      const [rbs, rbe] = interval(B);
      const direct = rs < rbe && rbs < re;
      const sev = classify(A, B, direct);
      const type = direct ? "overlap" : "insufficient_buffer";
      out.push({ key: keyOf(type, [A.id, B.id], Math.max(rs, rbs), Math.min(re, rbe)), type, severity: sev, event_ids: [A.id, B.id],
        range: [new Date(Math.min(rs, rbs)).toISOString(), new Date(Math.max(re, rbe)).toISOString()],
        explanation: direct ? `${label(A)} (${fmt(rs, prefs.timezone)}) overlaps ${label(B)} (${fmt(rbs, prefs.timezone)}).`
          : `There isn't enough time between ${label(A)} and ${label(B)} for the buffer you set.` });
    }
  }
  return dedupe([...out, ...detectOverload(events, prefs), ...detectProtected(events, prefs), ...detectDeadlineRisk(events)]);
}

const dayKey = (t: number, tz: string) => new Date(t).toLocaleDateString("en-CA", { timeZone: tz });
/** Days with more scheduled minutes than the user's limit, and long meeting runs. */
export function detectOverload(events: CalEvent[], prefs: Prefs): Finding[] {
  const byDay = new Map<string, CalEvent[]>();
  for (const e of events.filter((x) => active(x) && !x.all_day)) { const k = dayKey(ms(e.start_at), prefs.timezone); byDay.set(k, [...(byDay.get(k) || []), e]); }
  const out: Finding[] = [];
  for (const [day, list] of byDay) {
    const minutes = list.reduce((n, e) => n + (ms(e.end_at) - ms(e.start_at)) / MIN, 0);
    if (minutes > prefs.overload_minutes_per_day) out.push({ key: `overloaded_day:${day}`, type: "overloaded_day", severity: "low", event_ids: list.map((e) => e.id), range: [`${day}T00:00:00Z`, `${day}T23:59:59Z`], explanation: `${day} has ${Math.round(minutes / 60 * 10) / 10} hours scheduled, more than your limit of ${prefs.overload_minutes_per_day / 60} hours.` });
    const meetings = list.filter((e) => e.event_type === "meeting").sort((x, y) => ms(x.start_at) - ms(y.start_at));
    let runStart = 0, runEnd = 0, ids: string[] = [];
    for (const m of meetings) {
      const s = ms(m.start_at), e = ms(m.end_at);
      if (ids.length && s - runEnd < prefs.min_break_minutes * MIN) { runEnd = Math.max(runEnd, e); ids.push(m.id); } else { runStart = s; runEnd = e; ids = [m.id]; }
      if ((runEnd - runStart) / MIN > prefs.max_consecutive_meeting_minutes && ids.length > 1)
        out.push({ key: `consecutive_meetings:${day}:${ids[0]}`, type: "consecutive_meetings", severity: "low", event_ids: [...ids], range: [new Date(runStart).toISOString(), new Date(runEnd).toISOString()], explanation: `${ids.length} meetings in a row without a ${prefs.min_break_minutes}-minute break.` });
    }
  }
  return out;
}
/** Anything scheduled over a protected break or focus block that isn't itself protected. */
export function detectProtected(events: CalEvent[], prefs: Prefs): Finding[] {
  const act = events.filter((e) => active(e) && !e.all_day);
  const prot = act.filter((e) => prefs.protected_event_types.includes(e.event_type) || e.category === "break");
  const out: Finding[] = [];
  for (const p of prot) for (const e of act) {
    if (e.id === p.id || prot.includes(e)) continue;
    if (ms(e.start_at) < ms(p.end_at) && ms(p.start_at) < ms(e.end_at))
      out.push({ key: `protected_time:${p.id}:${e.id}`, type: "protected_time", severity: isFixed(e) ? "high" : "medium", event_ids: [p.id, e.id], range: [p.start_at, p.end_at], explanation: `${label(e)} is scheduled during your protected ${p.category === "break" ? "break" : "time"} (${label(p)}).` });
  }
  return out;
}
/** Tasks that end after their deadline. */
export function detectDeadlineRisk(events: CalEvent[]): Finding[] {
  return events.filter((e) => active(e) && e.deadline_at && ms(e.end_at) > ms(e.deadline_at))
    .map((e) => ({ key: `deadline_risk:${e.id}:${e.deadline_at}`, type: "deadline_risk", severity: "high" as Severity, event_ids: [e.id], range: [e.start_at, e.end_at] as [string, string], explanation: `${label(e)} is scheduled to finish after its deadline.` }));
}
export function dedupe(f: Finding[]): Finding[] { const m = new Map<string, Finding>(); for (const x of f) if (!m.has(x.key)) m.set(x.key, x); return [...m.values()]; }
/** Which event in a conflict is least disruptive to move (9.6 step 3), or null if neither may move. */
export function leastDisruptive(a: CalEvent, b: CalEvent): CalEvent | null {
  const movable = [a, b].filter((e) => !isFixed(e));
  if (!movable.length) return null;
  const score = (e: CalEvent) => RANK[e.priority] * 10 + (external(e) ? 5 : 0) + (e.deadline_at ? 3 : 0) + (e.flexibility === "highly_flexible" ? -2 : 0);
  return movable.sort((x, y) => score(x) - score(y))[0];
}
