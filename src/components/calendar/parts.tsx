"use client";
// Calendar building blocks: category colours (CLAUDE.md 3.1), event cards, mini calendar and views.
import { AlertTriangle, Bell, RefreshCw, CloudOff, Check } from "lucide-react";
import type { CalEvent } from "@/lib/calendar/types";
import { cx } from "@/lib/util";

export const CAT: Record<string, { bg: string; accent: string; label: string }> = {
  work: { bg: "#FDE8E8", accent: "#E74C3C", label: "Work" },
  personal: { bg: "#DCFCE7", accent: "#22C55E", label: "Personal" },
  break: { bg: "#FEF3C7", accent: "#EAB308", label: "Breaks" },
  event: { bg: "#DBEAFE", accent: "#3B82F6", label: "Events" },
  other: { bg: "#F1EFEA", accent: "#8A857D", label: "Other" },
};
export const SCHEDULE_TYPES = ["Daily Standup", "Weekly Review", "Team Meeting", "Lunch Break", "Client Meeting", "Other"];
export const scheduleType = (e: CalEvent) => SCHEDULE_TYPES.find((t) => t !== "Other" && e.title.toLowerCase().includes(t.toLowerCase().replace(" break", ""))) || "Other";

export const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const startOfDay = (d: Date) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
export const addDays = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
export const startOfWeek = (d: Date) => addDays(startOfDay(d), -((d.getDay() + 6) % 7)); // weeks start on Monday
export const hm = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
/** All-day events are calendar dates, so they're compared by date (not as 24-hour UTC blocks). */
export const onDay = (e: CalEvent, d: Date) => e.all_day ? e.start_at.slice(0, 10) <= dayKey(d) && dayKey(d) < (e.end_at.slice(0, 10) > e.start_at.slice(0, 10) ? e.end_at.slice(0, 10) : dayKey(addDays(new Date(e.start_at.slice(0, 10) + "T12:00"), 1)))
  : new Date(e.start_at) < addDays(startOfDay(d), 1) && new Date(e.end_at) > startOfDay(d);

export function SyncBadge({ e }: { e: CalEvent }) {
  if (e.owner_source === "sebastian" && e.sync_status === "local") return null;
  const m: Record<string, [any, string]> = { synced: [Check, "Synced with Google Calendar"], pending: [RefreshCw, "Syncing with Google Calendar"], failed: [CloudOff, "Not synced: Google Calendar didn't accept the change"], conflict: [AlertTriangle, "Changed in two places: needs resolving"] };
  const [I, t] = m[e.sync_status] || m.synced;
  return <I className={cx("w-3 h-3 shrink-0", e.sync_status === "failed" || e.sync_status === "conflict" ? "text-[#B42318]" : "")} aria-label={t}><title>{t}</title></I>;
}

/** One event on the calendar. */
export function EventCard({ e, conflict, compact, onClick, style }: { e: CalEvent; conflict?: boolean; compact?: boolean; onClick: () => void; style?: React.CSSProperties }) {
  const c = CAT[e.category] || CAT.other;
  const people = (e.attendees || []).filter((a) => !a.self).length;
  return (
    <button onClick={onClick} style={{ background: c.bg, borderLeftColor: c.accent, ...style }}
      className={cx("w-full text-left rounded-md border-l-[3px] px-1.5 py-1 text-[#1C1B19] overflow-hidden hover:brightness-[.97] focus:outline-none focus:ring-2 focus:ring-[#1C1B19]", conflict && "ring-2 ring-[#B42318]")}
      aria-label={`${e.title}, ${e.all_day ? "all day" : `${hm(e.start_at)} to ${hm(e.end_at)}`}, ${c.label}, from ${e.owner_source === "google" ? "Google Calendar" : "Sebastian"}${conflict ? ", has a conflict" : ""}`}>
      <span className="flex items-center gap-1 text-[11px] font-medium leading-tight">
        {conflict && <AlertTriangle className="w-3 h-3 text-[#B42318] shrink-0" aria-hidden />}
        <span className="truncate">{e.title}</span>
      </span>
      {!compact && (
        <span className="flex items-center gap-1.5 text-[10px] text-[#4A4741] mt-0.5">
          {!e.all_day && <span>{hm(e.start_at)}–{hm(e.end_at)}</span>}
          <span className="font-medium" style={{ color: c.accent }}>{c.label}</span>
          <span title={e.owner_source === "google" ? "From Google Calendar" : "Created in Sebastian"} className="rounded bg-white/70 px-1">{e.owner_source === "google" ? "G" : "S"}</span>
          {people > 0 && <span>{people} {people === 1 ? "guest" : "guests"}</span>}
          {(e as any).reminder_rules?.length ? <Bell className="w-2.5 h-2.5" aria-label="Has a reminder" /> : null}
          <SyncBadge e={e} />
        </span>
      )}
    </button>
  );
}

export function MiniCal({ cursor, onPick, marks }: { cursor: Date; onPick: (d: Date) => void; marks: Set<string> }) {
  const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1); const start = startOfWeek(first);
  const days = Array.from({ length: 42 }, (_, i) => addDays(start, i)); const today = dayKey(new Date());
  return (
    <div aria-label="Choose a date">
      <div className="flex items-center justify-between mb-1.5">
        <button onClick={() => onPick(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1))} aria-label="Previous month" className="w-7 h-7 rounded-full hover:bg-cream">‹</button>
        <span className="text-[13px] font-medium">{cursor.toLocaleDateString("en-GB", { month: "long", year: "numeric" })}</span>
        <button onClick={() => onPick(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1))} aria-label="Next month" className="w-7 h-7 rounded-full hover:bg-cream">›</button>
      </div>
      <div className="grid grid-cols-7 text-center text-[10px] text-muted">{["M", "T", "W", "T", "F", "S", "S"].map((d, i) => <span key={i}>{d}</span>)}</div>
      <div className="grid grid-cols-7 text-center">
        {days.map((d) => { const k = dayKey(d); return (
          <button key={k} onClick={() => onPick(d)} aria-label={d.toDateString()} className={cx("h-7 text-[11.5px] rounded-full relative", d.getMonth() !== cursor.getMonth() && "text-muted-soft", k === today && "bg-ink text-white", dayKey(cursor) === k && k !== today && "ring-1 ring-ink")}>
            {d.getDate()}{marks.has(k) && <span className={cx("absolute bottom-0.5 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full", k === today ? "bg-white" : "bg-gold")} />}
          </button>); })}
      </div>
    </div>
  );
}

/** Lays out overlapping events side by side within a day. */
export function lanes(list: CalEvent[]) {
  const sorted = [...list].sort((a, b) => a.start_at.localeCompare(b.start_at));
  const ends: number[] = []; const out = new Map<string, { lane: number; of: number }>();
  const groups: CalEvent[][] = []; let group: CalEvent[] = []; let groupEnd = 0;
  for (const e of sorted) {
    const s = Date.parse(e.start_at);
    if (group.length && s >= groupEnd) { groups.push(group); group = []; ends.length = 0; }
    let lane = ends.findIndex((t) => t <= s); if (lane < 0) { lane = ends.length; ends.push(0); }
    ends[lane] = Date.parse(e.end_at); group.push(e); out.set(e.id, { lane, of: 0 }); groupEnd = Math.max(groupEnd, Date.parse(e.end_at));
  }
  if (group.length) groups.push(group);
  for (const g of groups) { const n = Math.max(...g.map((e) => out.get(e.id)!.lane)) + 1; g.forEach((e) => (out.get(e.id)!.of = n)); }
  return out;
}

const HOUR_PX = 48;
/** Day and week views: a time grid with events placed by their local time. */
export function TimeGrid({ days, events, conflictIds, onOpen, onEmpty }: { days: Date[]; events: CalEvent[]; conflictIds: Set<string>; onOpen: (e: CalEvent) => void; onEmpty: (d: Date) => void }) {
  const hours = Array.from({ length: 24 }, (_, h) => h);
  return (
    <div className="rounded-2xl border border-line bg-paper overflow-hidden">
      <div className="grid border-b border-line" style={{ gridTemplateColumns: `52px repeat(${days.length}, minmax(0,1fr))` }}>
        <span />
        {days.map((d) => { const today = dayKey(d) === dayKey(new Date()); return (
          <div key={dayKey(d)} className="px-2 py-2 text-center border-l border-line">
            <span className="text-[11px] text-muted uppercase tracking-wide">{d.toLocaleDateString("en-GB", { weekday: "short" })}</span>
            <span className={cx("ml-1.5 inline-flex w-7 h-7 items-center justify-center rounded-full text-[13px]", today && "bg-ink text-white")}>{d.getDate()}</span>
            <div className="mt-1 space-y-0.5">{events.filter((e) => e.all_day && onDay(e, d)).map((e) => <EventCard key={e.id} e={e} compact conflict={conflictIds.has(e.id)} onClick={() => onOpen(e)} />)}</div>
          </div>); })}
      </div>
      <div className="overflow-y-auto max-h-[64vh]" ref={(el) => { if (el && !el.dataset.scrolled) { el.scrollTop = 7 * HOUR_PX; el.dataset.scrolled = "1"; } }}>
        <div className="grid relative" style={{ gridTemplateColumns: `52px repeat(${days.length}, minmax(0,1fr))` }}>
          {/* Each hour label sits exactly on its line (absolute positions, so nothing drifts down the day). */}
          <div className="relative" style={{ height: 24 * HOUR_PX }}>{hours.map((h) => h ? <span key={h} style={{ top: h * HOUR_PX - 7 }} className="absolute right-2 text-[10px] text-muted leading-none">{String(h).padStart(2, "0")}:00</span> : null)}</div>
          {days.map((d) => {
            const list = events.filter((e) => !e.all_day && onDay(e, d)); const L = lanes(list); const s0 = startOfDay(d).getTime();
            return (
              <div key={dayKey(d)} className="relative border-l border-line" style={{ height: 24 * HOUR_PX }} onDoubleClick={(ev) => { const y = ev.clientY - (ev.currentTarget as HTMLElement).getBoundingClientRect().top; const t = new Date(s0 + Math.floor(y / HOUR_PX * 2) * 30 * 60000); onEmpty(t); }}>
                {hours.map((h) => <div key={h} style={{ top: h * HOUR_PX }} className="absolute inset-x-0 border-t border-line/70" />)}
                {dayKey(d) === dayKey(new Date()) && <div aria-hidden style={{ top: ((Date.now() - s0) / 3600000) * HOUR_PX }} className="absolute inset-x-0 border-t-2 border-[#E74C3C] z-10" />}
                {list.map((e) => {
                  const top = Math.max(0, (Date.parse(e.start_at) - s0) / 3600000) * HOUR_PX;
                  const bottom = Math.min(24, (Date.parse(e.end_at) - s0) / 3600000) * HOUR_PX;
                  const { lane, of } = L.get(e.id)!;
                  return <div key={e.id} className="absolute px-0.5" style={{ top, height: Math.max(22, bottom - top), left: `${(lane / of) * 100}%`, width: `${100 / of}%` }}><EventCard e={e} compact={bottom - top < 40} conflict={conflictIds.has(e.id)} onClick={() => onOpen(e)} style={{ height: "100%" }} /></div>;
                })}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function MonthGrid({ cursor, events, conflictIds, onOpen, onDay: pickDay }: { cursor: Date; events: CalEvent[]; conflictIds: Set<string>; onOpen: (e: CalEvent) => void; onDay: (d: Date) => void }) {
  const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1); const start = startOfWeek(first);
  const days = Array.from({ length: 42 }, (_, i) => addDays(start, i));
  return (
    <div className="rounded-2xl border border-line bg-paper overflow-hidden">
      <div className="grid grid-cols-7 border-b border-line">{["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <div key={d} className="py-2 text-center text-[11px] uppercase tracking-wide text-muted">{d}</div>)}</div>
      <div className="grid grid-cols-7">
        {days.map((d) => { const list = events.filter((e) => onDay(e, d)).sort((a, b) => Number(b.all_day) - Number(a.all_day) || a.start_at.localeCompare(b.start_at)); const today = dayKey(d) === dayKey(new Date()); return (
          <div key={dayKey(d)} className={cx("min-h-[104px] border-b border-r border-line p-1", d.getMonth() !== cursor.getMonth() && "bg-canvas/60")}>
            <button onClick={() => pickDay(d)} className={cx("text-[12px] w-6 h-6 rounded-full", today && "bg-ink text-white", d.getMonth() !== cursor.getMonth() && !today && "text-muted-soft")} aria-label={`Open ${d.toDateString()}`}>{d.getDate()}</button>
            <div className="space-y-0.5 mt-0.5">{list.slice(0, 3).map((e) => <EventCard key={e.id} e={e} compact conflict={conflictIds.has(e.id)} onClick={() => onOpen(e)} />)}
              {list.length > 3 && <button onClick={() => pickDay(d)} className="text-[10.5px] text-muted px-1">+{list.length - 3} more</button>}</div>
          </div>); })}
      </div>
    </div>
  );
}
