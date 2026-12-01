"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Plane, BedDouble, Pause, Play, Square, WifiOff, ChevronLeft, Server } from "lucide-react";
import { Container } from "@/components/ui/Page";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/States";
import { toast } from "@/components/ui/Toast";
import { api } from "@/lib/api";
import { cx } from "@/lib/util";
import { StateBadge, Timeline, OfferCard, ApprovalPanel, PassengerForm, HotelCard } from "@/components/concierge/parts";

const WORKING = ["created", "understanding", "checking_permissions", "preparing", "executing", "reviewing", "approved", "completing", "verifying"];

/** One Booking session: what's really happening, persisted and resumable (Concierge design, CLAUDE.md 2.2). */
export default function SessionPage() {
  const { ref } = useParams<{ ref: string }>();
  const [d, setD] = useState<any>(null);
  const [lost, setLost] = useState(false);
  const [busy, setBusy] = useState("");
  const [pax, setPax] = useState<{ offer: string; ids: any[] } | null>(null);
  const [tab, setTab] = useState<"flights" | "stays">("flights");
  const [sort, setSort] = useState<"rank" | "price" | "time" | "stops">("rank");
  const [maxStops, setMaxStops] = useState<string>("");
  const timer = useRef<any>(null);

  const load = useCallback(async (advance: boolean) => {
    const r = await api<any>(`/api/concierge/sessions/${ref}${advance ? "/advance" : ""}`, advance ? {} : undefined, advance ? "POST" : "GET");
    if (r.ok) { setD(r); setLost(false); return r; }
    if ((r as any).offline || !r.error) setLost(true); else if (!d) toast.error(r.error);
    return null;
  }, [ref]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep working sessions moving one step at a time; re-check quietly while waiting for the user.
  useEffect(() => {
    let stop = false;
    const tick = async () => {
      const cur = await load(true);
      if (stop) return;
      const s = cur?.session;
      const working = s && WORKING.includes(s.state) && !s.paused_at;
      timer.current = setTimeout(tick, !cur ? 4000 : working ? 900 : 15000);
    };
    tick();
    return () => { stop = true; clearTimeout(timer.current); };
  }, [load]);

  const act = async (url: string, body: any, key: string) => {
    setBusy(key);
    const r = await api<any>(url, body);
    setBusy("");
    if (r.ok) setD(r); else toast.error(r.error || "That didn't work.");
    return r;
  };
  const choose = async (offerId: string, passengers?: any[]) => {
    const r = await act(`/api/concierge/sessions/${ref}/select`, { offer_id: offerId, passengers }, `choose-${offerId}`);
    if (!r.ok) return;
    if (r.changes?.length) toast.info(r.changes.join(" "));
    if (r.checkout === "needs_passengers") setPax({ offer: offerId, ids: r.passenger_ids });
    if (r.checkout === "awaiting_approval") { setPax(null); window.scrollTo({ top: 0, behavior: "smooth" }); }
    if (r.checkout === "not_configured") toast.info("Booking isn't available yet: live checkout hasn't been set up. Nothing was booked.");
  };

  if (!d) return <Container>{lost ? <p className="text-[14px] inline-flex gap-2 items-center"><WifiOff className="w-4 h-4" />Connection interrupted — checking session status…</p> : <Skeleton className="h-[480px]" />}</Container>;
  const s = d.session; const spec = s.task_spec;
  const pending = d.approvals.find((a: any) => a.status === "pending");
  const order = d.orders[0];
  const canChoose = s.state === "awaiting_selection" || s.state === "research_completed";
  const stops = (o: any) => o.slices.reduce((n: number, x: any) => n + x.stops, 0);
  const mins = (o: any) => o.slices.reduce((n: number, x: any) => n + (x.duration_minutes || 0), 0);
  const offers = d.offers.filter((r: any) => maxStops === "" || r.offer.slices.every((x: any) => x.stops <= Number(maxStops)))
    .sort((a: any, b: any) => sort === "price" ? Number(a.offer.total_amount) - Number(b.offer.total_amount) : sort === "time" ? mins(a.offer) - mins(b.offer) : sort === "stops" ? stops(a.offer) - stops(b.offer) : a.rank - b.rank);
  const terminal = ["completed", "research_completed", "failed", "cancelled", "expired"].includes(s.state);
  const hasBoth = d.offers.length > 0 && (d.hotels || []).length > 0;
  const show = (k: "flights" | "stays") => !hasBoth || tab === k;
  const chosenHotel = (d.hotels || []).find((h: any) => h.selected);

  return (
    <Container>
      <Link href="/booking" className="text-[13px] text-muted inline-flex items-center gap-1 mb-3"><ChevronLeft className="w-4 h-4" />Booking</Link>
      <header className="rounded-2xl border border-line bg-paper p-4 flex flex-wrap items-center gap-3">
        {spec.kind === "stays" ? <BedDouble className="w-6 h-6 text-gold" /> : <Plane className="w-6 h-6 text-gold" />}
        <div className="flex-1 min-w-[200px]"><p className="text-[11px] uppercase tracking-[.15em] text-muted">{spec.kind === "stays" ? "Stay" : spec.kind === "trip" ? "Trip" : "Flights"} · {s.public_session_ref}</p><h1 className="font-serif text-xl">{s.task_title}</h1>
          <p className="text-[11.5px] text-muted">Updated {new Date(s.updated_at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}{s.paused_at ? " · Paused" : ""}</p></div>
        <StateBadge state={s.state} />
        {!terminal && (s.paused_at
          ? <Button size="sm" variant="outline" onClick={() => act(`/api/concierge/sessions/${ref}/control`, { action: "resume" }, "resume")} loading={busy === "resume"}><Play className="w-3.5 h-3.5" />Resume</Button>
          : <Button size="sm" variant="outline" onClick={() => act(`/api/concierge/sessions/${ref}/control`, { action: "pause" }, "pause")} loading={busy === "pause"}><Pause className="w-3.5 h-3.5" />Pause</Button>)}
        {!terminal && <Button size="sm" variant="ghost" onClick={() => confirm("Stop this session? Nothing further will be done.") && act(`/api/concierge/sessions/${ref}/control`, { action: "stop" }, "stop")}><Square className="w-3.5 h-3.5" />Stop</Button>}
      </header>
      {lost && <p className="mt-3 text-[13px] rounded-xl bg-[#FEF3C7] text-[#92400E] px-3 py-2 inline-flex gap-2 items-center"><WifiOff className="w-4 h-4" />Connection interrupted — checking session status…</p>}
      <p className="mt-3 text-[12.5px] text-muted inline-flex items-start gap-1.5"><Server className="w-3.5 h-3.5 mt-0.5 shrink-0" /><span>How this works: {spec.kind !== "stays" ? "flights come from the Duffel flight API. " : ""}{spec.hotel?.enabled ? "Hotels come from Duffel Stays where it's enabled, otherwise from Google Maps with TripAdvisor ratings (availability not checked). " : ""}No browser is being used, and your device location isn't used.</span></p>

      <div className="grid lg:grid-cols-[minmax(0,1fr)_340px] gap-5 mt-4 items-start">
        <main className="space-y-4 min-w-0">
          {pending && s.state === "awaiting_approval" && <ApprovalPanel a={pending} busy={busy} onEdit={() => act(`/api/concierge/sessions/${ref}/approvals/${pending.id}`, { decision: "reject", reason: "Choosing a different flight" }, "reject")} onDecide={(dec) => act(`/api/concierge/sessions/${ref}/approvals/${pending.id}`, { decision: dec }, dec)} />}
          {s.state === "completed" && order?.status === "booking_confirmed" && (
            <section className="rounded-2xl border-2 border-[#22C55E] bg-paper p-5" aria-label="Booking confirmed">
              <p className="text-[11px] uppercase tracking-[.15em] text-[#2F6B4F]">Confirmed by Duffel</p>
              <h2 className="font-serif text-2xl">Booking reference {order.booking_reference}</h2>
              <p className="text-[13px] mt-1">{order.summary?.airline} · total {order.summary?.total}{order.summary?.mode ? ` · ${order.summary.mode}` : ""}</p>
              <p className="text-[12px] text-muted mt-2">{order.summary?.reminder}</p>
              {spec.hotel?.enabled && <p className="text-[12.5px] mt-2">{chosenHotel ? `Your chosen stay, ${chosenHotel.hotel.name}, isn't booked: confirm it on Booking.com.` : "Not completed: the stay isn't booked."}</p>}
            </section>)}
          {(s.state === "research_completed" || s.state === "cancelled") && (
            <section className="rounded-2xl border border-line bg-paper p-4 text-[13.5px]" aria-label="Summary">
              <p className="font-medium">Summary</p>
              <p className="mt-1">Requested: {s.task_title}.</p>
              <p>Completed: {[d.offers.length ? `compared ${d.offers.length} live flight offers from Duffel` : "", (d.hotels || []).length ? `found ${d.hotels.length} hotels` : ""].filter(Boolean).join(" and ") || "the search; nothing was returned"}.{chosenHotel ? ` You chose ${chosenHotel.hotel.name}.` : ""}</p>
              <p>Not done: no booking was made and nothing was paid.</p>
            </section>)}
          {s.state === "needs_attention" && <p className="rounded-xl bg-[#FDE8E8] text-[#7A1F1F] text-[13.5px] px-4 py-3">{s.last_error_message || "This session needs your attention. See the activity for details."}</p>}

          {hasBoth && (
            <div className="inline-flex rounded-full border border-line p-0.5" role="tablist" aria-label="Show">
              {([["flights", `Flights (${d.offers.length})`], ["stays", `Stays (${d.hotels.length})`]] as const).map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={cx("h-8 px-4 rounded-full text-[13px]", tab === k ? "bg-ink text-white" : "text-muted")}>{l}</button>)}
            </div>)}
          {d.offers.length > 0 && show("flights") && (
            <section aria-label="Flight offers" className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-serif text-xl mr-auto">Flights ({offers.length})</h2>
                <label className="text-[12.5px] text-muted">Sort <select value={sort} onChange={(e) => setSort(e.target.value as any)} className="h-9 px-2 rounded-lg border border-line bg-canvas text-ink"><option value="rank">Recommended</option><option value="price">Lowest price</option><option value="time">Shortest</option><option value="stops">Fewest stops</option></select></label>
                <label className="text-[12.5px] text-muted">Stops <select value={maxStops} onChange={(e) => setMaxStops(e.target.value)} className="h-9 px-2 rounded-lg border border-line bg-canvas text-ink"><option value="">Any</option><option value="0">Non-stop</option><option value="1">Up to 1</option></select></label>
                {s.state === "awaiting_selection" && <Button size="sm" variant="ghost" onClick={() => act(`/api/concierge/sessions/${ref}/control`, { action: "finish" }, "finish")}>Finish without booking</Button>}
              </div>
              {offers.map((r: any) => <OfferCard key={r.id} row={r} busy={busy === `choose-${r.id}`} disabled={!canChoose || !!s.paused_at || !!busy} onChoose={() => choose(r.id)} />)}
            </section>)}
          {(d.hotels || []).length > 0 && show("stays") && (
            <section aria-label="Stays" className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-serif text-xl mr-auto">Stays in {spec.hotel.destination} ({d.hotels.length})</h2>
                <span className="text-[12px] text-muted">{spec.hotel.check_in} to {spec.hotel.check_out} · {spec.adults} adult{spec.adults > 1 ? "s" : ""}{spec.children_ages.length ? `, ${spec.children_ages.length} child${spec.children_ages.length > 1 ? "ren" : ""}` : ""} · {spec.hotel.rooms} room{spec.hotel.rooms > 1 ? "s" : ""}</span>
                {!d.offers.length && s.state === "awaiting_selection" && <Button size="sm" variant="ghost" onClick={() => act(`/api/concierge/sessions/${ref}/control`, { action: "finish" }, "finish")}>Finish</Button>}
              </div>
              {d.hotels.map((r: any) => <HotelCard key={r.id} row={r} busy={busy === `hotel-${r.id}`} disabled={!canChoose || !!s.paused_at || !!busy} onChoose={() => act(`/api/concierge/sessions/${ref}/select-hotel`, { hotel_id: r.id }, `hotel-${r.id}`)} />)}
            </section>)}
        </main>
        <aside className="rounded-2xl border border-line bg-paper p-4 lg:sticky lg:top-4" aria-label="Activity">
          <h2 className="font-serif text-xl mb-3">Activity</h2>
          <Timeline events={d.events} />
        </aside>
      </div>
      {pax && <PassengerForm ids={pax.ids} busy={busy.startsWith("choose")} onClose={() => setPax(null)} onSubmit={(p) => choose(pax.offer, p)} />}
    </Container>
  );
}
