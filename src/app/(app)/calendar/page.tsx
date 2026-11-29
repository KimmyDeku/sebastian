"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Plus, Settings2, WifiOff, CalendarX2 } from "lucide-react";
import { Container } from "@/components/ui/Page";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/States";
import { toast } from "@/components/ui/Toast";
import { api } from "@/lib/api";
import type { CalEvent, Prefs } from "@/lib/calendar/types";
import { CAT, SCHEDULE_TYPES, scheduleType, MiniCal, TimeGrid, MonthGrid, startOfDay, startOfWeek, addDays, dayKey, onDay } from "@/components/calendar/parts";
import { EventForm, EventPanel, Attention, GooglePanel, PrefsDialog } from "@/components/calendar/panels";
import { cx } from "@/lib/util";

type View = "day" | "week" | "month";

/** Sebastian's calendar (CLAUDE.md section 3): one view of Sebastian's and Google's events. */
export default function CalendarPage() {
  const [view, setView] = useState<View>("week");
  const [cursor, setCursor] = useState(() => startOfDay(new Date()));
  const [events, setEvents] = useState<CalEvent[] | null>(null);
  const [error, setError] = useState("");
  const [online, setOnline] = useState(true);
  const [conns, setConns] = useState<{ connections: any[]; calendars: any[] }>({ connections: [], calendars: [] });
  const [attn, setAttn] = useState<{ findings: any[]; proposals: any[] } | null>(null);
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  const [cats, setCats] = useState<Set<string>>(new Set(Object.keys(CAT)));
  const [types, setTypes] = useState<Set<string>>(new Set(SCHEDULE_TYPES));
  const [source, setSource] = useState<"all" | "sebastian" | "google">("all");
  const [open, setOpen] = useState<CalEvent | null>(null);
  const [form, setForm] = useState<{ initial?: CalEvent | null; start?: Date } | null>(null);
  const [showPrefs, setShowPrefs] = useState(false);

  const range = useMemo(() => {
    if (view === "day") return { from: cursor, to: addDays(cursor, 1), days: [cursor] };
    if (view === "week") { const s = startOfWeek(cursor); return { from: s, to: addDays(s, 7), days: Array.from({ length: 7 }, (_, i) => addDays(s, i)) }; }
    const s = startOfWeek(new Date(cursor.getFullYear(), cursor.getMonth(), 1)); return { from: s, to: addDays(s, 42), days: [] };
  }, [view, cursor]);

  const load = useCallback(async () => {
    setError("");
    const r = await api<any>(`/api/calendar/events?from=${range.from.toISOString()}&to=${range.to.toISOString()}`, undefined, "GET");
    if (r.ok) setEvents(r.events); else { setEvents((e) => e || []); setError(r.offline ? "" : r.error || "The calendar couldn't load."); }
  }, [range.from, range.to]);
  const loadSide = useCallback(async () => {
    const [c, a, p] = await Promise.all([api<any>("/api/calendar/connections", undefined, "GET"), api<any>("/api/calendar/conflicts", undefined, "GET"), api<any>("/api/calendar/preferences", undefined, "GET")]);
    if (c.ok) setConns({ connections: c.connections, calendars: c.calendars });
    if (a.ok) setAttn({ findings: a.findings, proposals: a.proposals });
    if (p.ok) setPrefs(p.preferences);
  }, []);
  const refresh = useCallback(() => { load(); loadSide(); }, [load, loadSide]);
  useEffect(() => { setEvents(null); load(); }, [load]);
  useEffect(() => { loadSide(); }, [loadSide]);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("google");
    const msg: Record<string, [boolean, string]> = { connected: [true, "Google Calendar is connected, and your events were imported."], cancelled: [false, "Google Calendar wasn't connected."], invalid: [false, "That sign-in link expired. Please try again."], sync_failed: [false, "Connected, but the first import didn't finish. Use Sync now."], error: [false, "Google Calendar couldn't connect. Please try again."] };
    if (q && msg[q]) { (msg[q][0] ? toast.success : toast.error)(msg[q][1]); window.history.replaceState(null, "", "/calendar"); }
    const on = () => setOnline(navigator.onLine); on(); window.addEventListener("online", on); window.addEventListener("offline", on);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", on); };
  }, []);

  const shown = (events || []).filter((e) => cats.has(e.category) && types.has(scheduleType(e)) && (source === "all" || e.owner_source === source));
  const conflictIds = new Set((attn?.findings || []).filter((f) => ["overlap", "insufficient_buffer", "protected_time"].includes(f.finding_type)).flatMap((f) => f.event_ids));
  const marks = new Set((events || []).map((e) => dayKey(new Date(e.start_at))));
  const step = (n: number) => setCursor((c) => view === "day" ? addDays(c, n) : view === "week" ? addDays(c, 7 * n) : new Date(c.getFullYear(), c.getMonth() + n, 1));
  const title = view === "month" ? cursor.toLocaleDateString("en-GB", { month: "long", year: "numeric" }) : view === "day" ? cursor.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" })
    : `${range.days[0].toLocaleDateString("en-GB", { day: "numeric", month: "short" })} – ${range.days[6].toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}`;
  const canWriteGoogle = conns.calendars.some((c) => c.is_selected_for_sync && c.sync_direction === "read_write");
  const toggle = (set: Set<string>, k: string, f: (s: Set<string>) => void) => { const n = new Set(set); n.has(k) ? n.delete(k) : n.add(k); f(n); };
  const openById = async (id: string) => { const e = (events || []).find((x) => x.id === id); if (e) setOpen(e); else toast.info("That event is outside this view. Move the calendar to its date."); };
  const tz = prefs?.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone;

  return (
    <Container>
      <div className="flex flex-wrap items-center gap-3 mb-5">
        <h1 className="t-display text-[2rem] mr-auto">Calendar</h1>
        <span className="text-[12px] text-muted">{tz} · {shown.length} event{shown.length === 1 ? "" : "s"}</span>
        <Button variant="outline" onClick={() => setShowPrefs(true)} disabled={!prefs}><Settings2 className="w-4 h-4" />Preferences</Button>
        <Button onClick={() => setForm({})}><Plus className="w-4 h-4" />New event</Button>
      </div>
      {!online && <p className="mb-4 rounded-xl bg-[#FEF3C7] text-[#92400E] text-[13px] px-4 py-2.5 inline-flex items-center gap-2"><WifiOff className="w-4 h-4" />You're offline. Changes will need a connection.</p>}
      <div className="grid lg:grid-cols-[260px_minmax(0,1fr)] gap-5 items-start">
        <aside className="space-y-4">
          <div className="rounded-2xl border border-line bg-paper p-3"><MiniCal cursor={cursor} marks={marks} onPick={(d) => { setCursor(startOfDay(d)); if (view === "month") setView("day"); }} /></div>
          <Attention data={attn} onChanged={refresh} onOpenEvent={openById} />
          <section aria-label="Filters" className="rounded-2xl border border-line bg-paper p-4 space-y-3">
            <div><p className="text-[12px] text-muted mb-1.5">Categories</p>{Object.entries(CAT).map(([k, v]) => (
              <label key={k} className="flex items-center gap-2 text-[13px] py-0.5"><input type="checkbox" checked={cats.has(k)} onChange={() => toggle(cats, k, setCats)} /><span className="w-3 h-3 rounded-sm" style={{ background: v.bg, border: `2px solid ${v.accent}` }} />{v.label}</label>))}</div>
            <div><p className="text-[12px] text-muted mb-1.5">Schedule types</p>{SCHEDULE_TYPES.map((t) => <label key={t} className="flex items-center gap-2 text-[13px] py-0.5"><input type="checkbox" checked={types.has(t)} onChange={() => toggle(types, t, setTypes)} />{t}</label>)}</div>
            <div><p className="text-[12px] text-muted mb-1.5">Source</p><select value={source} onChange={(e) => setSource(e.target.value as any)} className="w-full h-9 px-2 rounded-lg border border-line bg-canvas text-[13px]"><option value="all">Everything</option><option value="sebastian">Sebastian</option><option value="google">Google Calendar</option></select></div>
          </section>
          <GooglePanel conns={conns.connections} cals={conns.calendars} onChanged={refresh} />
        </aside>
        <main>
          <div className="flex flex-wrap items-center gap-2 mb-3">
            <button onClick={() => step(-1)} aria-label="Previous" className="w-9 h-9 rounded-full border border-line hover:bg-cream inline-flex items-center justify-center"><ChevronLeft className="w-4 h-4" /></button>
            <button onClick={() => step(1)} aria-label="Next" className="w-9 h-9 rounded-full border border-line hover:bg-cream inline-flex items-center justify-center"><ChevronRight className="w-4 h-4" /></button>
            <button onClick={() => setCursor(startOfDay(new Date()))} className="h-9 px-4 rounded-full border border-line text-[13px] hover:bg-cream">Today</button>
            <h2 className="font-serif text-xl ml-1 mr-auto" aria-live="polite">{title}</h2>
            <div className="inline-flex rounded-full border border-line p-0.5" role="tablist" aria-label="View">{(["day", "week", "month"] as View[]).map((v) => <button key={v} role="tab" aria-selected={view === v} onClick={() => setView(v)} className={cx("h-8 px-4 rounded-full text-[13px] capitalize", view === v ? "bg-ink text-white" : "text-muted")}>{v === "day" ? "Daily" : v === "week" ? "Weekly" : "Monthly"}</button>)}</div>
          </div>
          {error && <p className="mb-3 rounded-xl bg-[#FDE8E8] text-[#B42318] text-[13px] px-4 py-2.5">{error} <button onClick={load} className="underline ml-1">Try again</button></p>}
          {events === null ? <Skeleton className="h-[520px]" />
            : view === "month" ? <MonthGrid cursor={cursor} events={shown} conflictIds={conflictIds} onOpen={setOpen} onDay={(d) => { setCursor(startOfDay(d)); setView("day"); }} />
            : <TimeGrid days={range.days} events={shown} conflictIds={conflictIds} onOpen={setOpen} onEmpty={(d) => setForm({ start: d })} />}
          {events && !events.length && !error && (
            <div className="mt-3 rounded-2xl border border-dashed border-line p-5 text-center">
              <CalendarX2 className="w-6 h-6 text-muted mx-auto" />
              <p className="text-[14px] mt-2">Nothing planned {view === "day" ? "today" : `this ${view}`}.</p>
              <p className="text-[12.5px] text-muted mt-1">Add an event, double-click a time, or connect Google Calendar to bring your plans in.</p>
            </div>
          )}
        </main>
      </div>
      {open && <EventPanel e={open} onClose={() => setOpen(null)} onEdit={() => { setForm({ initial: open }); setOpen(null); }} onChanged={refresh} />}
      {form && <EventForm initial={form.initial} start={form.start} canWriteGoogle={canWriteGoogle} onClose={() => setForm(null)} onSaved={refresh} />}
      {showPrefs && prefs && <PrefsDialog prefs={prefs} onClose={() => setShowPrefs(false)} onSaved={refresh} />}
    </Container>
  );
}
