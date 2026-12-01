"use client";
import { useState } from "react";
import { Check, Loader2, X, Clock, AlertTriangle, SkipForward, Hand } from "lucide-react";
import { Modal } from "../ui/Modal";
import { Button } from "../ui/Button";
import { cx } from "@/lib/util";

const STATE_TEXT: Record<string, [string, string]> = {
  created: ["Starting", "bg-cream"], understanding: ["Understanding", "bg-cream"], awaiting_clarification: ["Needs details", "bg-[#FEF3C7]"], checking_permissions: ["Checking connections", "bg-cream"],
  preparing: ["Preparing", "bg-cream"], executing: ["Working", "bg-cream"], reviewing: ["Comparing", "bg-cream"], awaiting_selection: ["Your choice", "bg-[#FEF3C7]"], awaiting_approval: ["Needs your approval", "bg-[#FEF3C7]"],
  approved: ["Approved", "bg-cream"], completing: ["Booking", "bg-cream"], verifying: ["Verifying", "bg-cream"], completed: ["Completed", "bg-[#DCFCE7]"], research_completed: ["Research complete", "bg-[#DCFCE7]"],
  needs_attention: ["Needs attention", "bg-[#FDE8E8]"], failed: ["Failed", "bg-[#FDE8E8]"], cancelled: ["Stopped", "bg-line"], expired: ["Expired", "bg-line"],
};
/** Status in words (never colour alone). */
export function StateBadge({ state, small }: { state: string; small?: boolean }) {
  const [t, bg] = STATE_TEXT[state] || [state, "bg-cream"];
  return <span className={cx("inline-flex items-center rounded-full text-ink whitespace-nowrap", bg, small ? "text-[10.5px] px-2 py-0.5" : "text-[12px] px-2.5 py-1")}>{t}</span>;
}

const ICON: Record<string, [any, string]> = { completed: [Check, "Done"], running: [Loader2, "In progress"], pending: [Clock, "Pending"], failed: [X, "Failed"], skipped: [SkipForward, "Skipped"], needs_user_action: [Hand, "Your turn"] };
export function Timeline({ events }: { events: any[] }) {
  const shown = events.filter((e) => e.result_summary);
  return (
    <ol className="space-y-2.5" aria-label="Activity">
      {shown.map((e) => { const [I, word] = ICON[e.result_status] || [Clock, ""]; return (
        <li key={e.id} className="flex gap-2.5 text-[13px]">
          <I className={cx("w-4 h-4 mt-0.5 shrink-0", e.result_status === "failed" ? "text-[#B42318]" : e.result_status === "needs_user_action" ? "text-gold" : "text-muted", e.result_status === "running" && "animate-spin")} aria-hidden />
          <span className="flex-1"><span className="sr-only">{word}: </span>{e.result_summary}
            <span className="block text-[11px] text-muted">{new Date(e.occurred_at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}{e.provider_name ? ` · ${e.provider_name}` : ""}{e.risk_level ? ` · ${e.risk_level}` : ""}</span></span>
        </li>); })}
    </ol>
  );
}

const hm = (m: number | null) => (m == null ? "Duration not provided" : `${Math.floor(m / 60)}h ${m % 60}m`);
/** Local time with the airport's time zone label (5.6). */
const local = (iso: string, tz: string | null) => `${new Date(`${iso.slice(0, 19)}Z`).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC" })}${tz ? ` (${tz.split("/").pop()?.replace("_", " ")} time)` : ""}`;

export function Journey({ s, label }: { s: any; label: string }) {
  return (
    <div className="text-[13px]">
      <p className="font-medium">{label}: {s.origin} → {s.destination} <span className="text-muted font-normal">· {hm(s.duration_minutes)} · {s.stops === 0 ? "Non-stop" : `${s.stops} stop${s.stops > 1 ? "s" : ""}`}</span></p>
      <ul className="mt-1 space-y-0.5 text-[12.5px]">{s.segments.map((g: any, i: number) => (
        <li key={i}>{g.flight_number || g.carrier} · {g.origin} {local(g.departing_at, g.origin_tz)} → {g.destination} {local(g.arriving_at, g.destination_tz)}{g.operating_carrier ? ` · operated by ${g.operating_carrier}` : ""}
          {s.layovers[i] && <span className="block text-muted">Change at {s.layovers[i].airport}: {s.layovers[i].minutes != null ? hm(s.layovers[i].minutes) : "layover time not provided"}</span>}</li>))}</ul>
    </div>
  );
}

export function OfferCard({ row, onChoose, busy, disabled }: { row: any; onChoose: () => void; busy: boolean; disabled: boolean }) {
  const o = row.offer; const stale = row.expires_at && Date.parse(row.expires_at) < Date.now();
  const bags = Array.from(new Set(o.slices.flatMap((s: any) => s.segments.map((g: any) => g.baggage ?? "Not provided by supplier"))));
  return (
    <article className={cx("rounded-2xl border bg-paper p-4", row.selected ? "border-ink" : "border-line")}>
      <div className="flex flex-wrap items-start gap-2">
        <div className="flex-1 min-w-[180px]"><p className="font-medium">{o.owner}</p><div className="flex flex-wrap gap-1 mt-1">{row.labels.map((l: string) => <span key={l} className="text-[11px] rounded-full bg-cream px-2 py-0.5">{l}</span>)}</div></div>
        <div className="text-right"><p className="font-serif text-2xl">{o.currency} {Number(o.total_amount).toFixed(2)}</p><p className="text-[11px] text-muted">Total{o.tax_amount ? ` incl. ${o.currency} ${o.tax_amount} taxes` : ""}</p></div>
      </div>
      {o.reasons?.length ? <p className="text-[12px] text-muted mt-2">{o.reasons.join(" ")}</p> : null}
      <div className="mt-3 space-y-2">{o.slices.map((s: any, i: number) => <Journey key={i} s={s} label={o.slices.length === 2 ? (i ? "Return" : "Outbound") : `Journey ${i + 1}`} />)}</div>
      <p className="text-[12px] mt-2"><b className="font-medium">Baggage:</b> {bags.join("; ")} · <b className="font-medium">Refund:</b> {o.conditions.refund} · <b className="font-medium">Changes:</b> {o.conditions.change}</p>
      {o.missing?.length ? <p className="text-[11.5px] text-muted mt-1">Not provided by supplier: {o.missing.join(", ")}.</p> : null}
      <div className="flex flex-wrap items-center gap-3 mt-3">
        <span className={cx("text-[11.5px]", stale ? "text-[#B42318]" : "text-muted")}>{stale ? <><AlertTriangle className="w-3 h-3 inline" /> Quote may be out of date; choosing it fetches the latest price</> : `Live quote from Duffel at ${new Date(row.retrieved_at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`}</span>
        <Button size="sm" className="ml-auto" onClick={onChoose} disabled={disabled} loading={busy}>Choose this flight</Button>
      </div>
    </article>
  );
}

/** The exact action being approved (2.2 D, 5.11). */
export function ApprovalPanel({ a, onDecide, onEdit, busy }: { a: any; onDecide: (d: "approve" | "reject") => void; onEdit: () => void; busy: string }) {
  const o = a.action_snapshot?.offer; const expired = a.expires_at && Date.parse(a.expires_at) < Date.now();
  return (
    <section className="rounded-2xl border-2 border-gold bg-paper p-5" aria-label="Approval needed">
      <p className="text-[11px] uppercase tracking-[.15em] text-gold">Approval needed · {a.risk_level === "R3" ? "Payment and booking" : "External action"}</p>
      <h2 className="font-serif text-2xl mt-1">Book this flight?</h2>
      <p className="text-[13.5px] mt-1">{a.target_summary}</p>
      {o && <div className="mt-3 space-y-2">{o.slices.map((s: any, i: number) => <Journey key={i} s={s} label={o.slices.length === 2 ? (i ? "Return" : "Outbound") : `Journey ${i + 1}`} />)}</div>}
      <dl className="grid sm:grid-cols-2 gap-x-6 gap-y-1.5 mt-3 text-[13px]">
        <div><dt className="text-muted text-[11.5px]">Travellers</dt><dd>{(a.action_snapshot?.passengers || []).map((p: any) => `${p.given_name} ${p.family_name}`).join(", ") || "—"}</dd></div>
        <div><dt className="text-muted text-[11.5px]">Total to pay</dt><dd className="font-medium">{a.currency} {Number(a.amount).toFixed(2)}</dd></div>
        <div><dt className="text-muted text-[11.5px]">Supplier</dt><dd>{a.provider_name}</dd></div>
        <div><dt className="text-muted text-[11.5px]">Payment</dt><dd>{a.action_snapshot?.payment}</dd></div>
        {o && <div className="sm:col-span-2"><dt className="text-muted text-[11.5px]">Conditions</dt><dd>{o.conditions.refund}. {o.conditions.change}.</dd></div>}
        {a.expires_at && <div className="sm:col-span-2"><dt className="text-muted text-[11.5px]">This price is held until</dt><dd className={cx(expired && "text-[#B42318]")}>{new Date(a.expires_at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}{expired ? " (expired: choose the flight again for the latest price)" : ""}</dd></div>}
      </dl>
      <p className="text-[12px] text-muted mt-3">Sebastian re-checks the price just before ordering. If anything changes, he'll ask you again.</p>
      <div className="flex flex-wrap gap-2 mt-4">
        <Button onClick={() => onDecide("approve")} disabled={!!expired || !!busy} loading={busy === "approve"}>Approve and book</Button>
        <Button variant="outline" onClick={onEdit} disabled={!!busy}>Choose a different flight</Button>
        <Button variant="ghost" onClick={() => onDecide("reject")} disabled={!!busy} loading={busy === "reject"}>Decline</Button>
      </div>
    </section>
  );
}

/** Asked only once the user chooses an offer to book (data minimisation, 10.3). */
export function PassengerForm({ ids, onSubmit, onClose, busy }: { ids: { id: string; type: string | null; age?: number | null }[]; onSubmit: (p: any[]) => void; onClose: () => void; busy: boolean }) {
  const [ps, setPs] = useState(ids.map((x) => ({ id: x.id, title: "ms", given_name: "", family_name: "", gender: "f", born_on: "", email: "", phone_number: "" })));
  const set = (i: number, k: string, v: string) => setPs(ps.map((p, j) => (j === i ? { ...p, [k]: v } : p)));
  const inp = "mt-1 w-full h-10 px-3 rounded-xl border border-line bg-canvas text-base md:text-[14px] outline-none focus:border-gold";
  return (
    <Modal open onClose={onClose} title="Who's travelling?">
      <p className="text-[13px] text-muted">The airline needs these details exactly as on each passport. They're used only for this booking.</p>
      {ps.map((p, i) => (
        <fieldset key={p.id} className="mt-4 grid sm:grid-cols-2 gap-3">
          <legend className="text-[13px] font-medium">Traveller {i + 1} {ids[i].type ? `(${ids[i].type})` : ids[i].age != null ? `(age ${ids[i].age})` : ""}</legend>
          <label className="block"><span className="text-[12px] text-muted">Title</span><select className={inp} value={p.title} onChange={(e) => set(i, "title", e.target.value)}>{["ms", "mrs", "miss", "mr", "dr"].map((t) => <option key={t} value={t}>{t[0].toUpperCase() + t.slice(1)}</option>)}</select></label>
          <label className="block"><span className="text-[12px] text-muted">Gender (as on passport)</span><select className={inp} value={p.gender} onChange={(e) => set(i, "gender", e.target.value)}><option value="f">Female</option><option value="m">Male</option></select></label>
          <label className="block"><span className="text-[12px] text-muted">Given names</span><input className={inp} value={p.given_name} onChange={(e) => set(i, "given_name", e.target.value)} required /></label>
          <label className="block"><span className="text-[12px] text-muted">Surname</span><input className={inp} value={p.family_name} onChange={(e) => set(i, "family_name", e.target.value)} required /></label>
          <label className="block"><span className="text-[12px] text-muted">Date of birth</span><input type="date" className={inp} value={p.born_on} onChange={(e) => set(i, "born_on", e.target.value)} required /></label>
          <label className="block"><span className="text-[12px] text-muted">Phone (international)</span><input className={inp} value={p.phone_number} onChange={(e) => set(i, "phone_number", e.target.value)} placeholder="+263771234567" required /></label>
          <label className="block sm:col-span-2"><span className="text-[12px] text-muted">Email</span><input type="email" className={inp} value={p.email} onChange={(e) => set(i, "email", e.target.value)} required /></label>
        </fieldset>
      ))}
      <div className="flex justify-end gap-2 mt-5"><Button variant="ghost" onClick={onClose}>Cancel</Button><Button onClick={() => onSubmit(ps)} loading={busy}>Continue to approval</Button></div>
    </Modal>
  );
}

/** One stay. A price appears only when a supplier returned it; otherwise availability is plainly "not checked". */
export function HotelCard({ row, onChoose, busy, disabled }: { row: any; onChoose: () => void; busy: boolean; disabled: boolean }) {
  const h = row.hotel;
  return (
    <article className={cx("rounded-2xl border bg-paper overflow-hidden flex flex-col sm:flex-row", row.selected ? "border-ink" : "border-line")}>
      {h.photo ? <img src={h.photo} alt="" loading="lazy" decoding="async" className="sm:w-44 h-36 sm:h-auto object-cover bg-cream" /> : <div className="sm:w-44 h-24 sm:h-auto bg-cream" aria-hidden />}
      <div className="p-4 flex-1 min-w-0">
        <div className="flex flex-wrap items-start gap-2">
          <div className="flex-1 min-w-[160px]">
            <p className="font-medium">{h.name}{row.selected && <span className="ml-2 text-[11px] rounded-full bg-ink text-white px-2 py-0.5">Your choice</span>}</p>
            <p className="text-[12px] text-muted">{h.address || "Address not provided"}{h.distance_km != null ? ` · ${h.distance_km} km from the centre (straight line)` : ""}</p>
          </div>
          <div className="text-right">
            {h.availability_checked && h.total_amount ? <><p className="font-serif text-xl">{h.currency} {Number(h.total_amount).toFixed(2)}</p><p className="text-[11px] text-muted">Total for {h.nights} night{h.nights > 1 ? "s" : ""} · available (Duffel Stays)</p></>
              : <p className="text-[11.5px] rounded-full bg-[#FEF3C7] text-[#92400E] px-2.5 py-1">Availability not checked</p>}
          </div>
        </div>
        <p className="text-[12.5px] mt-2">
          {h.rating ? <>★ {h.rating.value}{h.rating.count ? ` (${Number(h.rating.count).toLocaleString()} reviews)` : ""} on {h.rating.source}</> : "No rating provided"}
          {h.tripadvisor?.rating ? <> · ★ {h.tripadvisor.rating}{h.tripadvisor.reviews ? ` (${Number(h.tripadvisor.reviews).toLocaleString()} reviews)` : ""} on TripAdvisor</> : null}
          {h.stars ? <> · {h.stars}-star</> : null}
        </p>
        <div className="flex flex-wrap gap-2 mt-3">
          <a href={h.booking_url} target="_blank" rel="noopener noreferrer" className="h-9 px-3.5 rounded-full bg-ink text-white text-[12.5px] inline-flex items-center">Check availability on Booking.com</a>
          {h.tripadvisor?.url && <a href={h.tripadvisor.url} target="_blank" rel="noopener noreferrer" className="h-9 px-3.5 rounded-full border border-line text-[12.5px] inline-flex items-center">TripAdvisor reviews</a>}
          {h.maps_url && <a href={h.maps_url} target="_blank" rel="noopener noreferrer" className="h-9 px-3.5 rounded-full border border-line text-[12.5px] inline-flex items-center">Map</a>}
          <Button size="sm" variant="outline" onClick={onChoose} disabled={disabled || row.selected} loading={busy}>{row.selected ? "Chosen" : "Choose this stay"}</Button>
        </div>
      </div>
    </article>
  );
}
