"use client";
import { useCallback, useEffect, useState } from "react";
import { Crown, Check, Infinity as InfinityIcon, ShieldCheck } from "lucide-react";
import { Modal } from "./ui/Modal";
import { Button } from "./ui/Button";
import { Checkout } from "./billing/Checkout";
import { cx } from "@/lib/util";

type Usage = { feature: string; label: string; used: number; limit: number | null; remaining: number | null; period: string; resets_at?: string | null };

/** "3:42 pm tomorrow (Thursday)" in the user's own time. */
export function comeBackAt(iso?: string | null) {
  if (!iso) return "tomorrow";
  const d = new Date(iso), now = new Date();
  const time = d.toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit", hour12: true });
  const tomorrow = new Date(now); tomorrow.setDate(now.getDate() + 1);
  const day = d.toDateString() === now.toDateString() ? "today" : d.toDateString() === tomorrow.toDateString() ? `tomorrow (${d.toLocaleDateString("en-GB", { weekday: "long" })})` : d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
  return `${time} ${day}`;
}
type Status = { ok: boolean; enabled?: boolean; tier?: "admin" | "premium" | "free"; validUntil?: string | null; usage?: Usage[] };
type Plan = { id: string; name: string; price: number; currency: string; period_days: number | null };

export async function loadPlanStatus(): Promise<{ status: Status; plan: Plan | null }> {
  const [s, p] = await Promise.all([fetch("/api/paywall/status").then((r) => r.json()).catch(() => ({ ok: false })), fetch("/api/plans").then((r) => r.json()).catch(() => ({ ok: false }))]);
  return { status: s, plan: p.ok ? p.plans?.[0] || null : null };
}
const money = (p: Plan) => `${p.currency === "USD" ? "$" : `${p.currency} `}${Number(p.price).toFixed(Number(p.price) % 1 ? 2 : 0)}`;
const period = (p: Plan) => (p.period_days ? (p.period_days === 30 ? "for 30 days" : `for ${p.period_days} days`) : "once, no expiry");
const PERKS = ["Unlimited recipes, travel plans and bookings", "Unlimited Discover searches, Finance and Fashion", "Far more chat every day, and longer conversations", "Everything Sebastian adds next"];

export function UsageList({ usage, compact }: { usage: Usage[]; compact?: boolean }) {
  return (
    <ul className={cx("space-y-2", compact && "space-y-1.5")}>
      {usage.map((u) => {
        const pct = u.limit ? Math.min(100, (u.used / u.limit) * 100) : 0;
        return (
          <li key={u.feature} className="text-[12.5px]">
            <div className="flex justify-between gap-3"><span>{u.label}</span><span className={cx("text-muted text-right", u.limit != null && u.remaining === 0 && "text-[#B42318] font-medium")}>{u.limit == null ? <span className="inline-flex items-center gap-1"><InfinityIcon className="w-3.5 h-3.5" />Unlimited</span> : u.resets_at ? `Used up · back at ${comeBackAt(u.resets_at)}` : `${u.used} of ${u.limit} ${u.period === "month" ? "this month" : "today"}`}</span></div>
            {u.limit != null && <div className="h-1.5 rounded-full bg-cream mt-1 overflow-hidden"><div className={cx("h-full rounded-full", pct >= 100 ? "bg-[#B42318]" : pct >= 70 ? "bg-gold" : "bg-ink")} style={{ width: `${pct}%` }} /></div>}
          </li>
        );
      })}
    </ul>
  );
}

/** The paywall: shown whenever the server refuses a locked feature, or when the user chooses to upgrade. */
export function Paywall() {
  const [open, setOpen] = useState<any>(null);
  const [data, setData] = useState<{ status: Status; plan: Plan | null } | null>(null);
  const [pay, setPay] = useState(false);
  const refresh = useCallback(() => loadPlanStatus().then(setData), []);
  useEffect(() => {
    const show = (e: Event) => { setOpen((e as CustomEvent).detail || {}); refresh(); };
    window.addEventListener("sebastian-paywall", show); window.addEventListener("sebastian-open-paywall", show);
    return () => { window.removeEventListener("sebastian-paywall", show); window.removeEventListener("sebastian-open-paywall", show); };
  }, [refresh]);
  if (pay && data?.plan) return <Checkout plan={data.plan.id} onClose={() => { setPay(false); setOpen(null); refresh(); window.dispatchEvent(new Event("sebastian-plan-changed")); }} />;
  if (!open) return null;
  const premiumFair = open.required_action === "fair_use";
  const plan = data?.plan;
  const daily = !!open.resets_at;
  const what = String(open.label || "this feature").toLowerCase();
  return (
    <Modal open onClose={() => setOpen(null)} title={daily || premiumFair ? "You've reached today's limit" : "Unlock Sebastian Premium"}>
      {daily ? (
        <div className="rounded-xl bg-cream/70 border border-line px-4 py-3">
          <p className="text-[14px]">Thank you for using Sebastian today. You've used today's free {what}.</p>
          <p className="text-[14px] mt-1">Please come back after <b>{comeBackAt(open.resets_at)}</b>, when your allowance renews.</p>
        </div>
      ) : open.error ? <p className="text-[13.5px] rounded-xl bg-cream/70 border border-line px-3 py-2">{open.error}</p> : null}
      {daily && !premiumFair && <p className="text-[13px] text-muted mt-4">Or switch to Premium and carry on now:</p>}
      {!premiumFair && (
        <>
          <div className="mt-4 rounded-2xl bg-ink text-white p-5">
            <p className="inline-flex items-center gap-2 text-[12px] tracking-[.15em] uppercase text-[#E6C98F]"><Crown className="w-4 h-4" />Premium</p>
            <p className="font-serif text-4xl mt-2">{plan ? money(plan) : "…"}<span className="text-[15px] text-white/70 ml-2">{plan ? period(plan) : ""}</span></p>
            <ul className="mt-4 space-y-1.5">{PERKS.map((p) => <li key={p} className="flex gap-2 text-[13px] text-white/85"><Check className="w-4 h-4 text-[#E6C98F] shrink-0 mt-0.5" />{p}</li>)}</ul>
          </div>
          <Button className="w-full justify-center mt-4" disabled={!plan} onClick={() => setPay(true)}><Crown className="w-4 h-4" />Unlock for {plan ? money(plan) : "…"}</Button>
          <p className="text-[11.5px] text-muted mt-2 text-center inline-flex items-center justify-center gap-1 w-full"><ShieldCheck className="w-3.5 h-3.5" />EcoCash, card (via Paynow) or PayPal. Premium unlocks once your payment is confirmed.</p>
        </>
      )}
      {data?.status?.usage?.length ? <div className="mt-5"><p className="text-[12px] text-muted mb-2">Your usage</p><UsageList usage={data.status.usage} compact /></div> : null}
      <div className="flex justify-end mt-4"><Button variant="ghost" onClick={() => setOpen(null)}>{premiumFair ? "OK" : "Not now"}</Button></div>
    </Modal>
  );
}

/** Plan and usage, for Settings. */
export function PlanCard() {
  const [data, setData] = useState<{ status: Status; plan: Plan | null } | null>(null);
  useEffect(() => { const f = () => loadPlanStatus().then(setData); f(); window.addEventListener("sebastian-plan-changed", f); return () => window.removeEventListener("sebastian-plan-changed", f); }, []);
  const s = data?.status;
  if (!s?.ok || s.enabled === false) return null;
  const label = s.tier === "admin" ? "Admin: never limited" : s.tier === "premium" ? `Premium${s.validUntil ? ` until ${new Date(s.validUntil).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}` : ""}` : "Free";
  return (
    <div className="rounded-2xl border border-line p-4 mb-4">
      <div className="flex items-center justify-between gap-3">
        <div><p className="text-sm font-medium inline-flex items-center gap-1.5">{s.tier !== "free" && <Crown className="w-4 h-4 text-gold" />}{label}</p><p className="text-[12px] text-muted">Plan and usage</p></div>
        {s.tier !== "admin" && <Button size="sm" onClick={() => window.dispatchEvent(new CustomEvent("sebastian-open-paywall", { detail: {} }))}>{s.tier === "premium" ? "Extend" : `Unlock for ${data?.plan ? money(data.plan) : "$20"}`}</Button>}
      </div>
      {s.usage?.length ? <div className="mt-3"><UsageList usage={s.usage} /></div> : null}
    </div>
  );
}
