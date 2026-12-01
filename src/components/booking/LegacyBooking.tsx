"use client";
// Car rental, attractions, airport taxis and other transport: Sebastian's suggestions with estimated prices
// (no live supplier yet). Kept from the earlier Booking page, inside the new Booking design.
import { useCallback, useEffect, useRef, useState } from "react";
import { Sparkles, BedDouble, Plane, Car, Ticket, CarTaxiFront, Bus } from "lucide-react";
import { FilterBar, validate, type BookingType } from "./Filters";
import { Autopilot } from "./Autopilot";
import { Results } from "./Results";
import { GuestForm } from "./GuestForm";
import { ErrorState, Notice } from "../ui/States";
import { IMG } from "@/lib/images";
import { TASKS } from "@/lib/agentTasks";
import { api } from "@/lib/api";
import { fmtDate } from "@/lib/util";
const BUS_IMG = "https://images.unsplash.com/photo-1544620347-c4fd4a3d5957?auto=format&fit=crop&w=1400&q=70";
export const TYPES: { key: BookingType; label: string; icon: any; img: string; blurb: string; hero: string }[] = [
  { key: "stays", label: "Stays", icon: BedDouble, img: IMG.bookingPool, blurb: "Hotels, lodges and B&Bs", hero: "Find your next stay" },
  { key: "flights", label: "Flights", icon: Plane, img: IMG.flights, blurb: "Compare fares on trusted sites", hero: "Search flights at once" },
  { key: "cars", label: "Car rental", icon: Car, img: IMG.car, blurb: "Wheels for the road ahead", hero: "Rent the right car" },
  { key: "attractions", label: "Attractions", icon: Ticket, img: IMG.attractions, blurb: "Tours, museums, experiences", hero: "Things worth doing" },
  { key: "taxis", label: "Airport taxis", icon: CarTaxiFront, img: IMG.travelPlan, blurb: "Transfers to and from the airport", hero: "Arrive without the fuss" },
  { key: "bus", label: "Other transport", icon: Bus, img: BUS_IMG, blurb: "Buses, coaches, trains and ferries", hero: "Buses, trains and more" },
];
const FALLBACK: Record<BookingType, string[]> = { stays: [IMG.booking, IMG.bookingPool], flights: [IMG.flights], cars: [IMG.car], attractions: [IMG.attractions, IMG.travel], taxis: [IMG.car], bus: [BUS_IMG] };

const defaults = (sp: { get: (k: string) => string | null }) => ({
  dest: sp.get("dest") || "", checkin: sp.get("checkin") || "", checkout: sp.get("checkout") || "", adults: Number(sp.get("adults")) || 2, children: 0, rooms: 1,
  from: sp.get("from") || "", to: sp.get("to") || "", depart: sp.get("checkin") || "", ret: sp.get("checkout") || "", trip: "round", cabin: "Economy",
  where: sp.get("dest") || "", pickup: "", dropoff: "", age: 30, date: sp.get("checkin") || "", time: "", passengers: 1, mode: "Any",
});

function summaryRows(type: BookingType, f: any): [string, string][] {
  switch (type) {
    case "stays": return [["Destination", f.dest], ["Check-in", fmtDate(f.checkin)], ["Check-out", fmtDate(f.checkout)], ["Guests", `${f.adults} adult${f.adults === 1 ? "" : "s"}, ${f.children} ${f.children === 1 ? "child" : "children"}, ${f.rooms} room${f.rooms > 1 ? "s" : ""}`]];
    case "flights": return [["Route", `${f.from} → ${f.to}`], ["Departure", fmtDate(f.depart)], ...(f.trip === "round" ? [["Return", fmtDate(f.ret)] as [string, string]] : []), ["Travellers", `${f.adults}, ${String(f.cabin).replace("_", " ")}`]];
    case "cars": return [["Pick-up", `${f.where}, ${String(f.pickup).replace("T", " ")}`], ["Drop-off", String(f.dropoff).replace("T", " ")], ["Driver age", String(f.age)]];
    case "attractions": return [["Where", f.where], ["Date", fmtDate(f.date)]];
    case "taxis": return [["Route", `${f.from} → ${f.to}`], ["When", `${fmtDate(f.date)} ${f.time}`], ["Passengers", String(f.passengers)]];
    case "bus": return [["Route", `${f.from} → ${f.to}`], ["Date", fmtDate(f.date)], ["Passengers", String(f.passengers)], ["Transport", f.mode || "Any"]];
  }
}
const whereOf = (type: BookingType, f: any) => (type === "stays" ? f.dest : type === "flights" || type === "taxis" || type === "bus" ? `${f.from} → ${f.to}` : f.where);


export function LegacyBooking({ type, label }: { type: BookingType; label: string }) {
  const [f, setF] = useState<any>(() => defaults({ get: () => null }));
  const [view, setView] = useState<"form" | "results" | "details">("form");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [res, setRes] = useState<any>(null);
  const [pick, setPick] = useState<any>(null);
  const [autopilot, setAutopilot] = useState(false);
  const lastQuery = useRef<any>(null);
  const set = (k: string, v: any) => setF((p: any) => ({ ...p, [k]: v }));
  useEffect(() => { setView("form"); setRes(null); setErr(null); setPick(null); }, [type]);
  const run = useCallback(async (q: any, quiet = false) => {
    if (!quiet) { setBusy(true); setErr(null); }
    const r = await api("/api/booking", q);
    if (!quiet) setBusy(false);
    if (r.ok) setRes(r); else if (!quiet) setErr(r.error || "Search failed.");
  }, []);
  const search = () => {
    const v = validate(type, f);
    if (v) { setErr(v); return; }
    const q = { type, ...f };
    lastQuery.current = q; setRes(null); setView("results"); run(q);
  };
  return (
    <div className="rounded-2xl border border-line bg-paper p-5">
      <div className="flex flex-wrap items-center gap-3 mb-1">
        <h2 className="font-serif text-xl mr-auto">{label}</h2>
        <button type="button" onClick={() => setAutopilot(true)} className="inline-flex items-center gap-2 h-9 px-4 rounded-full border border-gold/60 text-[13px] hover:bg-gold-soft/40"><Sparkles className="w-4 h-4 text-gold" aria-hidden />Fill in by voice</button>
      </div>
      <p className="text-[12.5px] text-muted mb-4">Sebastian's suggestions with <b className="font-medium">estimated</b> prices: no live supplier is connected for this yet, so the provider confirms availability and the final price before you pay.</p>
      {view !== "details" && <><FilterBar type={type} f={f} set={set} onSearch={search} busy={busy} />{err && !busy && <div className="mt-4"><Notice tone="warning">{err}</Notice></div>}</>}
      {view === "results" && (err && !res ? <div className="mt-6"><ErrorState body={err} onRetry={search} /></div>
        : <Results type={type} where={whereOf(type, f)} res={res} loading={busy} onPick={(it) => { setPick(it); setView("details"); }} onRefresh={() => lastQuery.current && run(lastQuery.current)} fallbackImg={FALLBACK[type]} />)}
      {view === "details" && pick && <GuestForm type={type} item={pick} search={f} summary={summaryRows(type, f)} onBack={() => setView("results")} />}
      <Autopilot open={autopilot} title={`${label} search`} fields={TASKS[type === "bus" ? "bus" : type].slots.map((s) => ({ key: s.key, label: s.label, ask: s.ask, hint: s.hint, required: typeof s.required === "function" ? s.required(f) : !!s.required }))}
        values={f} onValues={(p) => setF((x: any) => ({ ...x, ...p }))} onClose={() => setAutopilot(false)} />
    </div>
  );
}
