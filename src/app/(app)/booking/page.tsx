"use client";
import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { BedDouble, Plane, Car, Ticket, CarTaxiFront, Bus, Loader2, ChevronRight } from "lucide-react";
import { Container } from "@/components/ui/Page";
import { Button } from "@/components/ui/Button";
import { toast } from "@/components/ui/Toast";
import { api } from "@/lib/api";
import { cx } from "@/lib/util";
import { StateBadge } from "@/components/concierge/parts";
import { LegacyBooking } from "@/components/booking/LegacyBooking";
import type { BookingType } from "@/components/booking/Filters";

const input = "mt-1 w-full h-11 px-3 rounded-xl border border-line bg-canvas text-base md:text-[14px] outline-none focus:border-gold";
const label = "text-[12.5px] text-muted";
type Kind = "flights" | "stays" | BookingType;
const KINDS: { key: Kind; label: string; icon: any; blurb: string; live: boolean }[] = [
  { key: "flights", label: "Flights", icon: Plane, blurb: "Live fares, compared and explained.", live: true },
  { key: "stays", label: "Stays", icon: BedDouble, blurb: "Real hotels near where you're going.", live: true },
  { key: "cars", label: "Car rental", icon: Car, blurb: "Wheels for the road ahead.", live: false },
  { key: "taxis", label: "Airport taxis", icon: CarTaxiFront, blurb: "Transfers to and from the airport.", live: false },
  { key: "attractions", label: "Attractions", icon: Ticket, blurb: "Tours, museums and experiences.", live: false },
  { key: "bus", label: "Other transport", icon: Bus, blurb: "Buses, coaches, trains and ferries.", live: false },
];

/** Booking, plain and simple: tell Sebastian what you need, watch him check, approve what matters. */
function BookingInner() {
  const router = useRouter(); const sp = useSearchParams();
  const initial = (sp.get("type") as Kind) || "flights";
  const [kind, setKind] = useState<Kind>(KINDS.some((k) => k.key === initial) ? initial : "flights");
  const [status, setStatus] = useState<any>(null);
  const [sessions, setSessions] = useState<any[] | null>(null);
  useEffect(() => {
    api<any>("/api/concierge/status", undefined, "GET").then((r) => r.ok && setStatus(r.providers));
    api<any>("/api/concierge/sessions", undefined, "GET").then((r) => setSessions(r.ok ? r.sessions : []));
  }, []);
  const pick = (k: Kind) => { setKind(k); router.replace(`/booking?type=${k}`, { scroll: false }); };
  const flights = status?.flights?.status;
  const meta = KINDS.find((k) => k.key === kind)!;
  return (
    <Container>
      <div className="flex items-center gap-3 mb-1"><BedDouble className="w-7 h-7 text-gold" /><h1 className="t-display text-[2rem]">Booking</h1></div>
      <p className="text-muted text-[14.5px] mb-6">Plain and simple. Tell Sebastian what you need, watch him check, and approve what matters.</p>
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 mb-5" role="tablist" aria-label="What would you like to book?">
        {KINDS.map((k) => (
          <button key={k.key} role="tab" aria-selected={kind === k.key} onClick={() => pick(k.key)}
            className={cx("text-left rounded-2xl bg-paper p-4 transition-colors", kind === k.key ? "border-2 border-ink" : "border border-line hover:bg-cream/40")}>
            <k.icon className={cx("w-5 h-5", kind === k.key ? "text-gold" : "text-muted")} />
            <p className="font-medium mt-2">{k.label}{!k.live && <span className="ml-1.5 text-[10.5px] font-normal text-muted">Estimates</span>}</p>
            <p className="text-[12.5px] text-muted">{k.blurb}</p>
          </button>
        ))}
      </div>
      {(kind === "flights" || kind === "stays") && (
        <div className="flex flex-wrap gap-2 mb-5 text-[12px]" aria-label="Connections">
          <span className="rounded-full border border-line px-3 py-1">Flights: {!status ? "checking…" : flights === "test" ? "Duffel (test mode: not real flights)" : flights === "live" ? "Duffel" : "not connected"}</span>
          <span className="rounded-full border border-line px-3 py-1">Stays: {!status ? "checking…" : status.hotels?.provider}</span>
        </div>)}
      <div className="grid lg:grid-cols-[minmax(0,1fr)_320px] gap-6 items-start">
        <div className="min-w-0">
          {kind === "flights" ? <FlightForm disabled={flights === "not_configured"} onStarted={(ref) => router.push(`/booking/${ref}`)} />
            : kind === "stays" ? <StaysForm onStarted={(ref) => router.push(`/booking/${ref}`)} />
            : <LegacyBooking type={kind as BookingType} label={meta.label} />}
        </div>
        <section className="rounded-2xl border border-line bg-paper p-4" aria-label="Recent bookings">
          <h2 className="font-serif text-xl">Recent</h2>
          {!sessions ? <p className="text-[13px] text-muted mt-2">Loading…</p> : !sessions.length ? <p className="text-[13px] text-muted mt-2">Your searches will appear here.</p> : (
            <ul className="mt-2 divide-y divide-line">{sessions.map((s) => (
              <li key={s.public_session_ref}><Link href={`/booking/${s.public_session_ref}`} className="flex items-center gap-2 py-2.5 hover:bg-cream/40 -mx-2 px-2 rounded-lg">
                <span className="flex-1 min-w-0"><span className="block text-[13px] truncate">{s.task_title}</span><span className="block text-[11px] text-muted">{new Date(s.created_at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span></span>
                <StateBadge state={s.state} small /><ChevronRight className="w-4 h-4 text-muted" /></Link></li>))}</ul>)}
        </section>
      </div>
    </Container>
  );
}
export default function BookingPage() { return <Suspense><BookingInner /></Suspense>; }

/** A stay: what's needed to check availability (destination, dates, guests, rooms). */
function StaysForm({ onStarted }: { onStarted: (ref: string) => void }) {
  const sp = useSearchParams();
  const [f, setF] = useState({ dest: sp.get("dest") || "", cin: sp.get("checkin") || "", cout: sp.get("checkout") || "", adults: Number(sp.get("adults")) || 1, kids: "", rooms: 1 });
  const [errs, setErrs] = useState<Record<string, string>>({}); const [busy, setBusy] = useState(false);
  const set = (k: string, v: any) => setF((x) => ({ ...x, [k]: v }));
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErrs({});
    const ages = f.kids.split(",").map((x) => x.trim()).filter(Boolean).map(Number);
    if (ages.some((a) => !Number.isInteger(a) || a < 0 || a > 17)) return setErrs({ kids: "Enter each child's age (0 to 17), separated by commas." });
    setBusy(true);
    const r = await api<any>("/api/concierge/sessions", { service: "booking", booking: { kind: "stays", legs: [], adults: Number(f.adults), children_ages: ages, hotel: { enabled: true, destination: f.dest, check_in: f.cin, check_out: f.cout, rooms: Number(f.rooms) }, device_location: false } });
    setBusy(false);
    if (r.ok) return onStarted(r.ref);
    if (r.issues) setErrs(Object.fromEntries(r.issues.map((i: any) => [i.path.split(".").slice(0, 2).join("."), i.message])));
    if (r.code !== "paywall") toast.error(r.error || "The search couldn't start.");
  };
  const err = (k: string) => errs[k] && <p className="text-[12px] text-[#B42318] mt-1" role="alert">{errs[k]}</p>;
  return (
    <form onSubmit={submit} className="rounded-2xl border border-line bg-paper p-5" aria-label="Stays">
      <h2 className="font-serif text-xl">A stay</h2>
      <div className="grid sm:grid-cols-2 gap-3 mt-4">
        <label className="block sm:col-span-2"><span className={label}>Where (city, area or landmark)</span><input className={input} value={f.dest} onChange={(e) => set("dest", e.target.value)} placeholder="Victoria Falls" required />{err("hotel.destination")}</label>
        <label className="block"><span className={label}>Check in</span><input type="date" className={input} value={f.cin} onChange={(e) => set("cin", e.target.value)} required />{err("hotel.check_in")}</label>
        <label className="block"><span className={label}>Check out</span><input type="date" className={input} value={f.cout} onChange={(e) => set("cout", e.target.value)} required />{err("hotel.check_out")}</label>
        <label className="block"><span className={label}>Adults</span><input type="number" min={1} max={9} className={input} value={f.adults} onChange={(e) => set("adults", e.target.value)} /></label>
        <label className="block"><span className={label}>Rooms</span><input type="number" min={1} max={9} className={input} value={f.rooms} onChange={(e) => set("rooms", e.target.value)} /></label>
        <label className="block sm:col-span-2"><span className={label}>Children's ages <span className="text-muted-soft">(optional; hotels need them to check availability)</span></span><input className={input} value={f.kids} onChange={(e) => set("kids", e.target.value)} placeholder="e.g. 4, 9" />{err("kids")}</label>
      </div>
      <p className="text-[12px] text-muted mt-4">Sebastian finds real hotels near there. Live availability and prices appear only where a supplier checks them; otherwise each hotel has a Booking.com link with your dates and guests filled in. Nothing is booked without you.</p>
      <Button type="submit" className="mt-4" disabled={busy}>{busy && <Loader2 className="w-4 h-4 animate-spin" />}Find stays</Button>
    </form>
  );
}

function FlightForm({ disabled, onStarted }: { disabled: boolean; onStarted: (ref: string) => void }) {
  const [f, setF] = useState({ trip: "return", from: "", to: "", depart: "", ret: "", adults: 1, kids: "" as string, cabin: "economy", budget: "", currency: "USD", stops: "", hotel: false, cin: "", cout: "" });
  const [errs, setErrs] = useState<Record<string, string>>({}); const [busy, setBusy] = useState(false);
  const set = (k: string, v: any) => setF((x) => ({ ...x, [k]: v }));
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErrs({});
    const ages = f.kids.split(",").map((x) => x.trim()).filter(Boolean).map(Number);
    if (ages.some((a) => !Number.isInteger(a) || a < 0 || a > 17)) return setErrs({ kids: "Enter each child's age (0 to 17), separated by commas." });
    const legs = f.trip === "return" ? [{ origin: f.from, destination: f.to, date: f.depart }, { origin: f.to, destination: f.from, date: f.ret }] : [{ origin: f.from, destination: f.to, date: f.depart }];
    const booking = { kind: f.hotel ? "trip" : "flights", trip_type: f.trip, legs, adults: Number(f.adults), children_ages: ages, cabin: f.cabin, budget: f.budget ? { amount: Number(f.budget), currency: f.currency } : null, max_stops: f.stops === "" ? null : Number(f.stops),
      hotel: { enabled: f.hotel, destination: f.to, check_in: f.cin || f.depart, check_out: f.cout || f.ret || undefined, rooms: 1 }, device_location: false };
    setBusy(true);
    const r = await api<any>("/api/concierge/sessions", { service: "booking", booking });
    setBusy(false);
    if (r.ok) return onStarted(r.ref);
    if (r.issues) setErrs(Object.fromEntries(r.issues.map((i: any) => [i.path.split(".").slice(0, 2).join("."), i.message])));
    if (r.code !== "paywall") toast.error(r.error || "The search couldn't start.");
  };
  const err = (k: string) => errs[k] && <p className="text-[12px] text-[#B42318] mt-1" role="alert">{errs[k]}</p>;
  return (
    <form onSubmit={submit} className="rounded-2xl border border-line bg-paper p-5" aria-label="Booking">
      <h2 className="font-serif text-xl">Flights{f.hotel ? " and a stay" : ""}</h2>
      {disabled && <p className="text-[13px] rounded-xl bg-[#FEF3C7] text-[#92400E] px-3 py-2 mt-3">Flight search isn't connected yet (the Duffel API token hasn't been set up). You can still search for a stay on its own.</p>}
      <div className="inline-flex rounded-full border border-line p-0.5 mt-4" role="radiogroup" aria-label="Trip type">{[["return", "Return"], ["one_way", "One way"]].map(([v, l]) => <button type="button" key={v} role="radio" aria-checked={f.trip === v} onClick={() => set("trip", v)} className={cx("h-8 px-4 rounded-full text-[13px]", f.trip === v ? "bg-ink text-white" : "text-muted")}>{l}</button>)}</div>
      <div className="grid sm:grid-cols-2 gap-3 mt-4">
        <label className="block"><span className={label}>From (city or airport)</span><input className={input} value={f.from} onChange={(e) => set("from", e.target.value)} placeholder="Harare" required />{err("legs.0")}</label>
        <label className="block"><span className={label}>To</span><input className={input} value={f.to} onChange={(e) => set("to", e.target.value)} placeholder="Dubai" required /></label>
        <label className="block"><span className={label}>Depart</span><input type="date" className={input} value={f.depart} onChange={(e) => set("depart", e.target.value)} required /></label>
        {f.trip === "return" && <label className="block"><span className={label}>Return</span><input type="date" className={input} value={f.ret} onChange={(e) => set("ret", e.target.value)} required />{err("legs.1")}{err("legs")}</label>}
        <label className="block"><span className={label}>Adults</span><input type="number" min={1} max={9} className={input} value={f.adults} onChange={(e) => set("adults", e.target.value)} /></label>
        <label className="block"><span className={label}>Children's ages <span className="text-muted-soft">(optional)</span></span><input className={input} value={f.kids} onChange={(e) => set("kids", e.target.value)} placeholder="e.g. 4, 9" />{err("kids")}</label>
        <label className="block"><span className={label}>Cabin</span><select className={input} value={f.cabin} onChange={(e) => set("cabin", e.target.value)}><option value="economy">Economy</option><option value="premium_economy">Premium economy</option><option value="business">Business</option><option value="first">First</option></select></label>
        <label className="block"><span className={label}>Stops <span className="text-muted-soft">(optional)</span></span><select className={input} value={f.stops} onChange={(e) => set("stops", e.target.value)}><option value="">Any</option><option value="0">Non-stop only</option><option value="1">Up to 1 stop</option><option value="2">Up to 2 stops</option></select></label>
        <label className="block sm:col-span-2"><span className={label}>Budget <span className="text-muted-soft">(optional: leave empty for no fixed budget)</span></span><div className="flex gap-2"><input type="number" min={1} className={input} value={f.budget} onChange={(e) => set("budget", e.target.value)} placeholder="No fixed budget" /><select className={cx(input, "w-28")} value={f.currency} onChange={(e) => set("currency", e.target.value)}>{["USD", "ZAR", "EUR", "GBP"].map((c) => <option key={c}>{c}</option>)}</select></div></label>
      </div>
      <label className="flex items-center gap-2 mt-4 text-[14px]"><input type="checkbox" checked={f.hotel} onChange={(e) => set("hotel", e.target.checked)} />Also look for a stay</label>
      {f.hotel && <div className="grid sm:grid-cols-2 gap-3 mt-2">
        <label className="block"><span className={label}>Check in</span><input type="date" className={input} value={f.cin || f.depart} onChange={(e) => set("cin", e.target.value)} /></label>
        <label className="block"><span className={label}>Check out</span><input type="date" className={input} value={f.cout || f.ret} onChange={(e) => set("cout", e.target.value)} />{err("hotel.check_out")}{err("hotel")}</label>
        <p className="sm:col-span-2 text-[12px] text-muted">Sebastian finds real hotels near {f.to || "your destination"}. Live availability and prices appear only where a supplier checks them; otherwise you'll get a Booking.com link with your dates filled in.</p>
      </div>}
      <p className="text-[12px] text-muted mt-4">Sebastian searches and compares. Nothing is booked or paid without your explicit approval of the exact flight and price. Your device location isn't used.</p>
      <Button type="submit" className="mt-4" disabled={busy || disabled}>{busy && <Loader2 className="w-4 h-4 animate-spin" />}Start search</Button>
    </form>
  );
}
