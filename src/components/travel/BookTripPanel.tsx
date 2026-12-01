"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { BedDouble, Plane, Loader2 } from "lucide-react";
import { Button } from "../ui/Button";
import { toast } from "../ui/Toast";
import { api } from "@/lib/api";
import type { Trip } from "@/lib/types";

const input = "mt-1 w-full h-11 px-3 rounded-xl border border-line bg-canvas text-base md:text-[14px] outline-none focus:border-gold";

/**
 * From an itinerary: Sebastian looks for hotels near the trip's destination for its dates, and flights from the
 * traveller's city, in one Booking session where the user picks both (or just the stay).
 */
export function BookTripPanel({ trip }: { trip: Trip }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ from: "", flights: true, adults: trip.travellers || 1, kids: "", rooms: 1, cabin: "economy" });
  const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const set = (k: string, v: any) => setF((x) => ({ ...x, [k]: v }));
  const city = String(trip.destination || "").split(",")[0].trim();
  const go = async (e: React.FormEvent) => {
    e.preventDefault(); setErr("");
    const ages = f.kids.split(",").map((x) => x.trim()).filter(Boolean).map(Number);
    if (ages.some((a) => !Number.isInteger(a) || a < 0 || a > 17)) return setErr("Enter each child's age (0 to 17), separated by commas.");
    if (f.flights && !f.from.trim()) return setErr("Where will you fly from?");
    const adults = Math.max(1, Number(f.adults) - ages.length);
    setBusy(true);
    const r = await api<any>("/api/concierge/sessions", { service: "booking", booking: {
      kind: f.flights ? "trip" : "stays", trip_type: "return",
      legs: f.flights ? [{ origin: f.from.trim(), destination: city, date: trip.start }, { origin: city, destination: f.from.trim(), date: trip.end }] : [],
      adults, children_ages: ages, cabin: f.cabin, hotel: { enabled: true, destination: trip.destination, check_in: trip.start, check_out: trip.end, rooms: Number(f.rooms) }, device_location: false } });
    setBusy(false);
    if (r.ok) return router.push(`/booking/${r.ref}`);
    if (r.code !== "paywall") { setErr(r.error || "The search couldn't start."); toast.error(r.error || "The search couldn't start."); }
  };
  return (
    <section className="rounded-3xl bg-paper border border-line p-5 md:p-7" aria-label="Book your stay and flight">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex-1 min-w-[220px]">
          <h2 className="t-h3 inline-flex items-center gap-2"><BedDouble className="w-5 h-5 text-gold" aria-hidden />Book your stay and flight</h2>
          <p className="text-[13px] text-muted mt-1">Sebastian finds hotels near {city} for {trip.start} to {trip.end}, and flights from your city. You choose what suits you; nothing is booked without your approval.</p>
        </div>
        {!open && <Button onClick={() => setOpen(true)}>Find a stay and flights</Button>}
      </div>
      {open && (
        <form onSubmit={go} className="grid sm:grid-cols-2 gap-3 mt-4">
          <label className="flex items-center gap-2 sm:col-span-2 text-[14px]"><input type="checkbox" checked={f.flights} onChange={(e) => set("flights", e.target.checked)} /><Plane className="w-4 h-4 text-muted" />Also find flights</label>
          {f.flights && <label className="block"><span className="text-[12.5px] text-muted">Flying from</span><input className={input} value={f.from} onChange={(e) => set("from", e.target.value)} placeholder="Harare" /></label>}
          {f.flights && <label className="block"><span className="text-[12.5px] text-muted">Cabin</span><select className={input} value={f.cabin} onChange={(e) => set("cabin", e.target.value)}><option value="economy">Economy</option><option value="premium_economy">Premium economy</option><option value="business">Business</option><option value="first">First</option></select></label>}
          <label className="block"><span className="text-[12.5px] text-muted">Travellers (including children)</span><input type="number" min={1} max={9} className={input} value={f.adults} onChange={(e) => set("adults", e.target.value)} /></label>
          <label className="block"><span className="text-[12.5px] text-muted">Rooms</span><input type="number" min={1} max={9} className={input} value={f.rooms} onChange={(e) => set("rooms", e.target.value)} /></label>
          <label className="block sm:col-span-2"><span className="text-[12.5px] text-muted">Children's ages <span className="text-muted-soft">(if any; hotels need them)</span></span><input className={input} value={f.kids} onChange={(e) => set("kids", e.target.value)} placeholder="e.g. 4, 9" /></label>
          {err && <p className="sm:col-span-2 text-[12.5px] text-[#B42318]" role="alert">{err}</p>}
          <div className="sm:col-span-2 flex gap-2"><Button type="submit" disabled={busy}>{busy && <Loader2 className="w-4 h-4 animate-spin" />}Search</Button><Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button></div>
        </form>
      )}
    </section>
  );
}
