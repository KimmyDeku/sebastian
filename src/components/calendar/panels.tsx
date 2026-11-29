"use client";
import { useEffect, useState } from "react";
import { Sparkles, Loader2, Trash2, Clock, MapPin, Link2, Users, History, ShieldCheck, Lock, X } from "lucide-react";
import { Modal } from "../ui/Modal";
import { Button } from "../ui/Button";
import { toast } from "../ui/Toast";
import { api } from "@/lib/api";
import type { CalEvent, Prefs } from "@/lib/calendar/types";
import { CAT, hm, SyncBadge } from "./parts";
import { cx } from "@/lib/util";

const input = "mt-1 w-full h-10 px-3 rounded-xl border border-line bg-canvas text-base md:text-[14px] outline-none focus:border-gold";
const localInput = (iso: string) => { const d = new Date(iso); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };
const tz = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/* ---------- Create or edit ---------- */
export function EventForm({ initial, start, canWriteGoogle, onClose, onSaved }: { initial?: CalEvent | null; start?: Date; canWriteGoogle: boolean; onClose: () => void; onSaved: () => void }) {
  const s0 = start || new Date(Math.ceil(Date.now() / 1800000) * 1800000);
  const [f, setF] = useState<any>(() => initial ? { ...initial, start_local: localInput(initial.start_at), end_local: localInput(initial.end_at), reminder: (initial as any).reminder_rules?.[0] ?? 30 }
    : { title: "", category: "work", event_type: "meeting", start_local: localInput(s0.toISOString()), end_local: localInput(new Date(s0.getTime() + 3600000).toISOString()), all_day: false, priority: "normal", flexibility: "fixed", location: "", meeting_url: "", description: "", travel_buffer_before_minutes: 0, travel_buffer_after_minutes: 0, reminder: 30, user_locked: false, write_to_google: canWriteGoogle });
  const [nl, setNl] = useState(""); const [busy, setBusy] = useState(false); const [ask, setAsk] = useState("");
  const set = (k: string, v: any) => setF((x: any) => ({ ...x, [k]: v }));
  const google = initial?.owner_source === "google";
  const parse = async () => {
    if (!nl.trim()) return; setBusy(true); setAsk("");
    const r = await api<any>("/api/calendar/parse", { text: nl }); setBusy(false);
    if (!r.ok) return toast.error(r.error || "Sebastian couldn't read that.");
    if (r.clarify) return setAsk(r.clarify);
    const d = r.draft; const st = new Date(d.start_local);
    setF((x: any) => ({ ...x, title: d.title, category: d.category || x.category, event_type: d.event_type || x.event_type, flexibility: d.flexibility || x.flexibility, priority: d.priority || x.priority, location: d.location || "", start_local: d.start_local, end_local: localInput(new Date(st.getTime() + (d.duration_minutes || 60) * 60000).toISOString()) }));
  };
  const save = async () => {
    const st = new Date(f.start_local), en = new Date(f.end_local);
    if (!f.title.trim()) return toast.error("Please give the event a title.");
    if (isNaN(st.getTime()) || isNaN(en.getTime()) || en < st) return toast.error("Please check the start and end times.");
    const fields: any = { title: f.title.trim(), start_at: st.toISOString(), end_at: en.toISOString(), timezone: tz(), all_day: !!f.all_day, location: f.location || null, description: f.description || null };
    if (!google) Object.assign(fields, { category: f.category, event_type: f.event_type, priority: f.priority, flexibility: f.flexibility, meeting_url: f.meeting_url || null, travel_buffer_before_minutes: Number(f.travel_buffer_before_minutes) || 0, travel_buffer_after_minutes: Number(f.travel_buffer_after_minutes) || 0, user_locked: !!f.user_locked, reminder_rules: f.reminder === "" ? [] : [Number(f.reminder)] });
    else Object.assign(fields, { category: f.category, priority: f.priority, flexibility: f.flexibility });
    setBusy(true);
    const r = initial ? await api<any>(`/api/calendar/events/${initial.id}`, { ...fields, expected_version: initial.version }, "PATCH") : await api<any>("/api/calendar/events", { ...fields, write_to_google: !!f.write_to_google });
    setBusy(false);
    if (!r.ok) return toast.error(r.error || "The event couldn't be saved.");
    // Honest about Google (12.5): only say "updated" when it was verified.
    toast.success(r.google === "synced" ? "Saved, and confirmed in Google Calendar." : r.google === "failed" ? "Saved in Sebastian. Google Calendar didn't accept it yet; you can retry from the event." : r.google === "not_connected" ? "Saved in Sebastian. Connect Google Calendar with write access to add it there." : "Saved.");
    onSaved(); onClose();
  };
  return (
    <Modal open onClose={onClose} title={initial ? "Edit event" : "New event"}>
      {!initial && (
        <div className="rounded-2xl bg-cream/60 border border-line p-3 mb-4">
          <label className="text-[12px] text-muted" htmlFor="nl">Or just say it</label>
          <div className="flex gap-2 mt-1"><input id="nl" value={nl} onChange={(e) => setNl(e.target.value)} onKeyDown={(e) => e.key === "Enter" && parse()} placeholder="Lunch with Tendai on Friday at 1 at Amanzi" className={cx(input, "mt-0 bg-paper")} />
            <Button onClick={parse} disabled={busy || !nl.trim()}>{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}Fill in</Button></div>
          {ask && <p className="text-[12.5px] mt-2 text-[#9A3412]">{ask}</p>}
        </div>
      )}
      {google && <p className="text-[12px] text-muted mb-3">From Google Calendar. Time, title, place and notes are updated there too; guests and other details stay as they are.</p>}
      <div className="grid sm:grid-cols-2 gap-3">
        <label className="block sm:col-span-2"><span className="text-[12px] text-muted">Title</span><input className={input} value={f.title} onChange={(e) => set("title", e.target.value)} /></label>
        <label className="block"><span className="text-[12px] text-muted">Starts</span><input type="datetime-local" className={input} value={f.start_local} onChange={(e) => set("start_local", e.target.value)} /></label>
        <label className="block"><span className="text-[12px] text-muted">Ends</span><input type="datetime-local" className={input} value={f.end_local} onChange={(e) => set("end_local", e.target.value)} /></label>
        <label className="block"><span className="text-[12px] text-muted">Category</span><select className={input} value={f.category} onChange={(e) => set("category", e.target.value)}>{Object.entries(CAT).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></label>
        {!google && <label className="block"><span className="text-[12px] text-muted">Type</span><select className={input} value={f.event_type} onChange={(e) => set("event_type", e.target.value)}>{["meeting", "appointment", "task", "deadline", "reminder", "travel", "focus_block", "break"].map((t) => <option key={t} value={t}>{t.replace("_", " ")}</option>)}</select></label>}
        <label className="block"><span className="text-[12px] text-muted">Priority</span><select className={input} value={f.priority} onChange={(e) => set("priority", e.target.value)}>{["low", "normal", "high", "critical"].map((t) => <option key={t}>{t}</option>)}</select></label>
        <label className="block"><span className="text-[12px] text-muted">Can Sebastian move it?</span><select className={input} value={f.flexibility} onChange={(e) => set("flexibility", e.target.value)}><option value="fixed">No, it's fixed</option><option value="flexible">Yes, if needed</option><option value="highly_flexible">Yes, any time</option></select></label>
        <label className="block sm:col-span-2"><span className="text-[12px] text-muted">Place</span><input className={input} value={f.location || ""} onChange={(e) => set("location", e.target.value)} /></label>
        {!google && <>
          <label className="block"><span className="text-[12px] text-muted">Travel or preparation before (minutes)</span><input type="number" min={0} className={input} value={f.travel_buffer_before_minutes} onChange={(e) => set("travel_buffer_before_minutes", e.target.value)} /></label>
          <label className="block"><span className="text-[12px] text-muted">Reminder</span><select className={input} value={f.reminder} onChange={(e) => set("reminder", e.target.value)}><option value="">None</option>{[5, 15, 30, 60, 1440].map((m) => <option key={m} value={m}>{m >= 1440 ? "1 day before" : m >= 60 ? "1 hour before" : `${m} minutes before`}</option>)}</select></label>
          <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" checked={!!f.user_locked} onChange={(e) => set("user_locked", e.target.checked)} />Lock it (Sebastian never moves it)</label>
          {!initial && <label className={cx("flex items-center gap-2 text-[13px]", !canWriteGoogle && "opacity-50")}><input type="checkbox" disabled={!canWriteGoogle} checked={!!f.write_to_google} onChange={(e) => set("write_to_google", e.target.checked)} />Also add to Google Calendar</label>}
        </>}
        <label className="block sm:col-span-2"><span className="text-[12px] text-muted">Notes</span><textarea className={cx(input, "h-20 py-2")} value={f.description || ""} onChange={(e) => set("description", e.target.value)} /></label>
      </div>
      <div className="flex justify-end gap-2 mt-5"><Button variant="ghost" onClick={onClose}>Cancel</Button><Button onClick={save} loading={busy}>Save</Button></div>
    </Modal>
  );
}

/* ---------- Details, history and "find another time" ---------- */
export function EventPanel({ e, onClose, onEdit, onChanged }: { e: CalEvent; onClose: () => void; onEdit: () => void; onChanged: () => void }) {
  const [hist, setHist] = useState<any[] | null>(null);
  const [slots, setSlots] = useState<any[] | null>(null);
  const [busy, setBusy] = useState("");
  const c = CAT[e.category] || CAT.other;
  useEffect(() => { api<any>(`/api/calendar/events/${e.id}/history`, undefined, "GET").then((r) => setHist(r.ok ? r.history : [])); }, [e.id, e.version]);
  const find = async () => {
    setBusy("find"); const dur = Math.round((Date.parse(e.end_at) - Date.parse(e.start_at)) / 60000);
    const r = await api<any>("/api/calendar/slots", { duration_minutes: dur, from: new Date().toISOString(), to: new Date(Date.now() + 14 * 86400000).toISOString(), deadline: e.deadline_at || null, ignore_event_ids: [e.id] });
    setBusy(""); r.ok ? setSlots(r.slots) : toast.error(r.error || "Couldn't find times.");
  };
  const moveTo = async (start: string) => {
    setBusy(start);
    const p = await api<any>("/api/calendar/reschedule/proposals", { event_id: e.id, start, reason: "Chosen by you" });
    const r = p.ok ? await api<any>("/api/calendar/reschedule/approve", { proposal_id: p.proposal.id }) : p;
    setBusy("");
    if (!r.ok) return toast.error(r.error || "It couldn't be moved. Your event is unchanged.");
    toast.success(r.google === "synced" ? `Moved to ${when(start)}, and confirmed in Google Calendar.` : `Moved to ${when(start)}.`);
    onChanged(); onClose();
  };
  const del = async () => {
    if (!confirm(e.owner_source === "google" ? "Delete this event from Google Calendar too?" : "Delete this event?")) return;
    setBusy("del"); const r = await api<any>(`/api/calendar/events/${e.id}?version=${e.version}`, undefined, "DELETE"); setBusy("");
    if (!r.ok) return toast.error(r.error || "It couldn't be deleted."); toast.success("Deleted."); onChanged(); onClose();
  };
  const guests = (e.attendees || []).filter((a) => !a.self);
  return (
    <aside aria-label="Event details" className="fixed z-[55] inset-y-0 right-0 w-full sm:w-[400px] bg-paper border-l border-line shadow-lift overflow-y-auto">
      <div className="h-2" style={{ background: c.accent }} />
      <div className="p-5">
        <div className="flex items-start gap-2"><h2 className="font-serif text-2xl flex-1">{e.title}</h2><button onClick={onClose} aria-label="Close" className="w-9 h-9 rounded-full hover:bg-cream inline-flex items-center justify-center"><X className="w-4 h-4" /></button></div>
        <div className="flex flex-wrap gap-1.5 mt-2 text-[11.5px]">
          <span className="rounded-full px-2 py-0.5" style={{ background: c.bg, color: c.accent }}>{c.label}</span>
          <span className="rounded-full px-2 py-0.5 bg-cream">{e.owner_source === "google" ? "Google Calendar" : "Sebastian"}</span>
          <span className="rounded-full px-2 py-0.5 bg-cream inline-flex items-center gap-1"><SyncBadge e={e} />{{ local: "Only in Sebastian", pending: "Syncing", synced: "Synced", failed: "Sync failed", conflict: "Needs resolving" }[e.sync_status]}</span>
          {e.user_locked && <span className="rounded-full px-2 py-0.5 bg-cream inline-flex items-center gap-1"><Lock className="w-3 h-3" />Locked</span>}
          <span className="rounded-full px-2 py-0.5 bg-cream">{e.flexibility === "fixed" ? "Fixed" : "Flexible"}</span>
        </div>
        <ul className="mt-4 space-y-2 text-[13.5px]">
          <li className="flex gap-2"><Clock className="w-4 h-4 text-muted shrink-0 mt-0.5" />{e.all_day ? `All day, ${new Date(e.start_at).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })}` : `${when(e.start_at)} – ${hm(e.end_at)}`} <span className="text-muted text-[11.5px]">({e.timezone})</span></li>
          {e.location && <li className="flex gap-2"><MapPin className="w-4 h-4 text-muted shrink-0 mt-0.5" />{e.location}</li>}
          {e.meeting_url && <li className="flex gap-2"><Link2 className="w-4 h-4 text-muted shrink-0 mt-0.5" /><a href={e.meeting_url} target="_blank" rel="noopener noreferrer" className="underline break-all">Join link</a></li>}
          {guests.length > 0 && <li className="flex gap-2"><Users className="w-4 h-4 text-muted shrink-0 mt-0.5" />{guests.map((g) => g.name || g.email).join(", ")}</li>}
        </ul>
        {/* Event text is shown as plain text only (untrusted content, 12.4). */}
        {e.description && <p className="mt-3 text-[13px] text-ink/80 whitespace-pre-wrap break-words">{e.description}</p>}
        {!e.availability_only && (
          <div className="flex flex-wrap gap-2 mt-5">
            <Button size="sm" variant="outline" onClick={onEdit}>Edit</Button>
            <Button size="sm" variant="outline" onClick={find} loading={busy === "find"}>Find another time</Button>
            <Button size="sm" variant="ghost" onClick={del} loading={busy === "del"}><Trash2 className="w-3.5 h-3.5" />Delete</Button>
          </div>
        )}
        {slots && (
          <div className="mt-4 rounded-2xl border border-line p-3">
            <p className="text-[12.5px] font-medium mb-2">{slots.length ? "Free times that respect your working hours and buffers" : "No free time found in the next two weeks."}</p>
            <ul className="space-y-1.5">{slots.map((s) => <li key={s.start}><button onClick={() => moveTo(s.start)} disabled={!!busy} className="w-full text-left rounded-xl border border-line px-3 py-2 hover:bg-cream/60"><span className="text-[13px] font-medium">{when(s.start)}</span><span className="block text-[11px] text-muted">{s.reasons.join(" · ")}</span>{busy === s.start && <Loader2 className="w-3.5 h-3.5 animate-spin inline" />}</button></li>)}</ul>
          </div>
        )}
        <section className="mt-6">
          <h3 className="text-[13px] font-medium inline-flex items-center gap-1.5"><History className="w-4 h-4" />What Sebastian did</h3>
          {!hist ? <p className="text-[12px] text-muted mt-2">Loading…</p> : !hist.length ? <p className="text-[12px] text-muted mt-2">Nothing yet.</p> : (
            <ol className="mt-2 space-y-2">{hist.map((h, i) => (
              <li key={i} className="text-[12px] border-l-2 border-line pl-3">
                <span className="font-medium">{h.operation.replace(/_/g, " ")}</span> <span className="text-muted">{when(h.created_at)}</span>
                {h.previous?.start_at && h.next?.start_at && <span className="block">{when(h.previous.start_at)} → {when(h.next.start_at)}</span>}
                {h.reason && <span className="block text-muted">Reason: {h.reason}</span>}
                {h.provider_status && h.provider_status !== "not_applicable" && <span className="block text-muted">Google Calendar: {h.verification === "verified" ? "updated and confirmed" : h.provider_status}</span>}
              </li>))}</ol>)}
        </section>
      </div>
    </aside>
  );
}

/* ---------- Needs your attention ---------- */
export function Attention({ data, onChanged, onOpenEvent }: { data: { findings: any[]; proposals: any[] } | null; onChanged: () => void; onOpenEvent: (id: string) => void }) {
  const [busy, setBusy] = useState("");
  if (!data || (!data.findings.length && !data.proposals.length)) return null;
  const act = async (url: string, b: any, ok: string) => { setBusy(JSON.stringify(b)); const r = await api<any>(url, b); setBusy(""); if (!r.ok) toast.error(r.error || "That didn't work."); else { toast.success(ok); onChanged(); } };
  const sev: Record<string, string> = { critical: "bg-[#B42318] text-white", high: "bg-[#FDE8E8] text-[#B42318]", medium: "bg-[#FEF3C7] text-[#92400E]", low: "bg-cream text-muted" };
  return (
    <section aria-label="Needs your attention" className="rounded-2xl border border-line bg-paper p-4">
      <h2 className="text-[14px] font-medium inline-flex items-center gap-1.5"><ShieldCheck className="w-4 h-4 text-gold" />Needs your attention</h2>
      <ul className="mt-3 space-y-2.5">
        {data.proposals.map((p) => (
          <li key={p.id} className="rounded-xl border border-ink/20 p-3">
            <p className="text-[13px] font-medium">Move {p.calendar_events?.title || "this event"}?</p>
            <p className="text-[12px] mt-0.5">{when(p.current_start)} → <b>{when(p.proposed_start)}</b></p>
            <p className="text-[11.5px] text-muted mt-0.5">{p.reason} {p.updates_google ? "Google Calendar will be updated too." : ""} Expires {when(p.expires_at)}.</p>
            <div className="flex flex-wrap gap-1.5 mt-2">
              <Button size="sm" onClick={() => act("/api/calendar/reschedule/approve", { proposal_id: p.id }, "Done, and checked.")} loading={busy === JSON.stringify({ proposal_id: p.id })}>Approve</Button>
              <Button size="sm" variant="outline" onClick={() => act("/api/calendar/reschedule/reject", { proposal_id: p.id }, "Left as it is.")}>Reject</Button>
              <Button size="sm" variant="ghost" onClick={() => onOpenEvent(p.event_id)}>Choose another time</Button>
            </div>
          </li>
        ))}
        {data.findings.filter((f) => f.status === "open").map((f) => (
          <li key={f.id} className="rounded-xl border border-line p-3">
            <div className="flex items-start gap-2"><span className={cx("text-[10px] uppercase tracking-wide rounded-full px-2 py-0.5", sev[f.severity])}>{f.severity}</span><p className="text-[12.5px] flex-1">{f.explanation}</p></div>
            <div className="flex gap-1.5 mt-2">{f.event_ids?.[0] && <Button size="sm" variant="outline" onClick={() => onOpenEvent(f.event_ids[f.event_ids.length - 1])}>Open</Button>}
              <Button size="sm" variant="ghost" onClick={() => act("/api/calendar/conflicts", { finding_id: f.id, action: "dismiss" }, "Dismissed.")}>Dismiss</Button></div>
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ---------- Google connection and calendars ---------- */
export function GooglePanel({ conns, cals, onChanged }: { conns: any[]; cals: any[]; onChanged: () => void }) {
  const [ask, setAsk] = useState(false); const [busy, setBusy] = useState("");
  const connect = async (mode: "read" | "read_write") => { setBusy(mode); const r = await api<any>("/api/calendar/google/connect", { mode }); setBusy(""); if (r.ok) window.location.href = r.url; else toast.error(r.error || "Google Calendar couldn't start connecting."); };
  const patch = async (b: any) => { const r = await api<any>("/api/calendar/connections", b, "PATCH"); if (!r.ok) toast.error(r.error || "That couldn't be changed."); onChanged(); };
  const label: Record<string, string> = { connected: "Connected", syncing: "Syncing…", synced: "Synced", sync_delayed: "Sync delayed", sync_failed: "Sync failed", reauthorization_required: "Reconnect needed" };
  return (
    <section aria-label="Google Calendar" className="rounded-2xl border border-line bg-paper p-4">
      <h2 className="text-[14px] font-medium">Google Calendar</h2>
      {!conns.length ? (<><p className="text-[12px] text-muted mt-1">Not connected.</p><Button size="sm" className="mt-2" onClick={() => setAsk(true)}>Sync to Google Calendar</Button></>) : conns.map((c) => (
        <div key={c.id} className="mt-2">
          <p className="text-[12.5px]"><b>{c.provider_account_id}</b> · <span className={cx(c.connection_status.includes("fail") || c.connection_status.includes("reauth") ? "text-[#B42318]" : "text-[#2F6B4F]")}>{label[c.connection_status] || c.connection_status}</span></p>
          <p className="text-[11px] text-muted">{c.last_successful_sync_at ? `Last synced ${when(c.last_successful_sync_at)}` : "Not synced yet"}{c.can_write ? " · can add events" : " · read only"}</p>
          <div className="flex flex-wrap gap-1.5 mt-2">
            {c.connection_status === "reauthorization_required" ? <Button size="sm" onClick={() => setAsk(true)}>Reconnect</Button>
              : <Button size="sm" variant="outline" loading={busy === "sync"} onClick={async () => { setBusy("sync"); const r = await api<any>("/api/calendar/sync", { connection_id: c.id }); setBusy(""); const x = r.results?.[0]; x?.ok ? toast.success(`Synced: ${x.changed} updated.`) : toast.error(x?.error || r.error || "Sync failed."); onChanged(); }}>Sync now</Button>}
            {!c.can_write && <Button size="sm" variant="ghost" onClick={() => connect("read_write")}>Allow adding events</Button>}
            <Button size="sm" variant="ghost" onClick={async () => { if (!confirm("Disconnect Google Calendar? Its events will disappear from Sebastian; nothing is deleted in Google.")) return; await api("/api/calendar/google/disconnect", { connection_id: c.id }); onChanged(); }}>Disconnect</Button>
          </div>
        </div>
      ))}
      {cals.length > 0 && (
        <ul className="mt-3 space-y-2 border-t border-line pt-3">
          {cals.map((k) => (
            <li key={k.id} className="text-[12px]">
              <label className="flex items-center gap-2 font-medium"><input type="checkbox" checked={k.is_selected_for_sync} onChange={(e) => patch({ id: k.id, is_selected_for_sync: e.target.checked })} />{k.calendar_name}{k.is_primary && <span className="text-[10px] text-muted">(main)</span>}</label>
              {k.is_selected_for_sync && (
                <div className="pl-6 mt-1 space-y-0.5 text-muted">
                  <label className="flex items-center gap-2"><input type="checkbox" checked={k.availability_only} onChange={(e) => patch({ id: k.id, availability_only: e.target.checked })} />Show as busy only (hide details)</label>
                  {["owner", "writer"].includes(k.access_role) && <label className="flex items-center gap-2"><input type="checkbox" checked={k.sync_direction === "read_write"} onChange={(e) => patch({ id: k.id, sync_direction: e.target.checked ? "read_write" : "read" })} />Let Sebastian add and move events</label>}
                  {k.sync_direction === "read_write" && <label className="flex items-center gap-2"><input type="checkbox" checked={k.allow_delete} onChange={(e) => patch({ id: k.id, allow_delete: e.target.checked })} />Allow deleting Google events (off by default)</label>}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {ask && (
        <Modal open onClose={() => setAsk(false)} title="Connect Google Calendar">
          <p className="text-[13.5px] text-muted">Sebastian will show your Google events alongside your own, check for clashes, and remind you about what's coming. Your Google sign-in is stored encrypted on Sebastian's server and never shown to the AI. You can disconnect at any time.</p>
          <div className="space-y-2 mt-4">
            <button onClick={() => connect("read")} className="w-full text-left rounded-2xl border border-line p-3 hover:bg-cream/50"><span className="block text-[14px] font-medium">Read only {busy === "read" && <Loader2 className="w-3.5 h-3.5 animate-spin inline" />}</span><span className="block text-[12px] text-muted">See and monitor your Google events. Sebastian can't change anything there.</span></button>
            <button onClick={() => connect("read_write")} className="w-full text-left rounded-2xl border border-line p-3 hover:bg-cream/50"><span className="block text-[14px] font-medium">Read and add events {busy === "read_write" && <Loader2 className="w-3.5 h-3.5 animate-spin inline" />}</span><span className="block text-[12px] text-muted">Also add Sebastian's events to Google, and move events you approve. Deleting stays off unless you switch it on.</span></button>
          </div>
        </Modal>
      )}
    </section>
  );
}

/* ---------- Preferences and autonomy (5.5, 10.1) ---------- */
export function PrefsDialog({ prefs, onClose, onSaved }: { prefs: Prefs; onClose: () => void; onSaved: () => void }) {
  const [p, setP] = useState<any>(prefs); const [busy, setBusy] = useState(false);
  const set = (k: string, v: any) => setP((x: any) => ({ ...x, [k]: v }));
  const LEVELS = [["Monitor only", "Sebastian spots conflicts and tells you. He never moves anything."], ["Suggest (recommended)", "Sebastian finds better times and asks you to approve each change."], ["Move flexible tasks", "Sebastian moves tasks you've marked flexible by himself and tells you. Meetings, appointments and breaks still need your approval."], ["Your rules", "Like the level above, plus events you've marked 'Sebastian may move'. Sensitive changes always need approval."]];
  const save = async () => { setBusy(true); const r = await api<any>("/api/calendar/preferences", { timezone: p.timezone, working_days: p.working_days, work_start: p.work_start, work_end: p.work_end, lunch_start: p.lunch_start || null, lunch_end: p.lunch_end || null, min_break_minutes: Number(p.min_break_minutes), default_duration_minutes: Number(p.default_duration_minutes), default_buffer_minutes: Number(p.default_buffer_minutes), max_consecutive_meeting_minutes: Number(p.max_consecutive_meeting_minutes), overload_minutes_per_day: Number(p.overload_minutes_per_day), autonomy_level: Number(p.autonomy_level), max_auto_moves_per_event: Number(p.max_auto_moves_per_event), min_notice_minutes: Number(p.min_notice_minutes), protected_event_types: p.protected_event_types, quiet_start: p.quiet_start || null, quiet_end: p.quiet_end || null, reminder_defaults: p.reminder_defaults }, "PATCH"); setBusy(false); if (!r.ok) return toast.error(r.error || "Couldn't save."); toast.success("Preferences saved."); onSaved(); onClose(); };
  const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  return (
    <Modal open onClose={onClose} title="Scheduling preferences">
      <p className="text-[13px] font-medium">How much may Sebastian do by himself?</p>
      <div className="space-y-1.5 mt-2" role="radiogroup">{LEVELS.map(([t, d], i) => (
        <label key={i} className={cx("flex gap-2.5 rounded-xl border p-2.5 cursor-pointer", Number(p.autonomy_level) === i ? "border-ink" : "border-line")}><input type="radio" name="lvl" checked={Number(p.autonomy_level) === i} onChange={() => set("autonomy_level", i)} className="mt-1" /><span><span className="block text-[13px] font-medium">{t}</span><span className="block text-[11.5px] text-muted">{d}</span></span></label>))}</div>
      <div className="grid grid-cols-2 gap-3 mt-4">
        <label className="block col-span-2"><span className="text-[12px] text-muted">Working days</span><div className="flex gap-1 mt-1">{days.map((d, i) => <button key={d} type="button" onClick={() => set("working_days", p.working_days.includes(i) ? p.working_days.filter((x: number) => x !== i) : [...p.working_days, i].sort())} aria-pressed={p.working_days.includes(i)} className={cx("w-10 h-9 rounded-lg border text-[12px]", p.working_days.includes(i) ? "bg-ink text-white border-ink" : "border-line")}>{d}</button>)}</div></label>
        {[["work_start", "Work starts"], ["work_end", "Work ends"], ["lunch_start", "Lunch from"], ["lunch_end", "Lunch until"], ["quiet_start", "Quiet hours from"], ["quiet_end", "Quiet hours until"]].map(([k, l]) => <label key={k} className="block"><span className="text-[12px] text-muted">{l}</span><input type="time" className={input} value={p[k] || ""} onChange={(e) => set(k, e.target.value)} /></label>)}
        {[["min_break_minutes", "Break between meetings (min)"], ["default_buffer_minutes", "Default buffer (min)"], ["max_consecutive_meeting_minutes", "Longest run of meetings (min)"], ["overload_minutes_per_day", "Too busy after (min a day)"], ["min_notice_minutes", "Don't auto-move within (min)"], ["max_auto_moves_per_event", "Most auto-moves per event"]].map(([k, l]) => <label key={k} className="block"><span className="text-[12px] text-muted">{l}</span><input type="number" min={0} className={input} value={p[k]} onChange={(e) => set(k, e.target.value)} /></label>)}
        <label className="block col-span-2"><span className="text-[12px] text-muted">Timezone</span><input className={input} value={p.timezone} onChange={(e) => set("timezone", e.target.value)} /></label>
      </div>
      <div className="flex justify-end gap-2 mt-5"><Button variant="ghost" onClick={onClose}>Cancel</Button><Button onClick={save} loading={busy}>Save</Button></div>
    </Modal>
  );
}
