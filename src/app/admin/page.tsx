"use client";
import { useCallback, useEffect, useState } from "react";
import { Star, LogOut, Search, Loader2, Crown, Users, Wallet, MessageSquareHeart } from "lucide-react";
import { SebastianMark } from "@/components/SebastianMark";
import { cx } from "@/lib/util";

const box = "rounded-2xl border border-line bg-paper p-5";
const input = "h-10 px-3 rounded-xl border border-line bg-canvas text-[14px] outline-none focus:border-gold";
const btn = "h-10 px-4 rounded-full bg-ink text-white text-[13.5px] inline-flex items-center gap-1.5 disabled:opacity-50";
const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const Stars = ({ n }: { n: number }) => <span className="inline-flex" aria-label={`${n} out of 5 stars`}>{[1, 2, 3, 4, 5].map((i) => <Star key={i} className={cx("w-4 h-4", i <= n ? "fill-gold text-gold" : "text-line")} />)}</span>;

export default function Admin() {
  const [authed, setAuthed] = useState<boolean | null>(null);
  useEffect(() => { fetch("/api/admin/session", { cache: "no-store" }).then((r) => r.json()).then((j) => setAuthed(!!j.ok)).catch(() => setAuthed(false)); }, []);
  if (authed === null) return null;
  return authed ? <Console onSignOut={() => setAuthed(false)} /> : <SignIn onIn={() => setAuthed(true)} />;
}

function SignIn({ onIn }: { onIn: () => void }) {
  const [email, setEmail] = useState(""); const [pw, setPw] = useState(""); const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  const go = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setErr("");
    const r = await fetch("/api/admin/session", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: pw }) }).catch(() => null);
    setBusy(false); setPw("");
    if (r?.ok) onIn(); else setErr((await r?.json().catch(() => null))?.error || "Those details aren't right.");
  };
  return (
    <main className="min-h-screen flex items-center justify-center p-5">
      <form onSubmit={go} className={cx(box, "w-full max-w-sm")} autoComplete="on">
        <div className="flex justify-center mb-4"><SebastianMark size={44} /></div>
        <h1 className="font-serif text-2xl text-center">Sign in</h1>
        <label className="block mt-5"><span className="text-[12px] text-muted">Email</span><input className={cx(input, "w-full mt-1")} type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
        <label className="block mt-3"><span className="text-[12px] text-muted">Password</span><input className={cx(input, "w-full mt-1")} type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} required /></label>
        {err && <p className="text-[13px] text-[#B42318] mt-3" role="alert">{err}</p>}
        <button className={cx(btn, "w-full justify-center mt-5")} disabled={busy}>{busy && <Loader2 className="w-4 h-4 animate-spin" />}Sign in</button>
      </form>
    </main>
  );
}

function Console({ onSignOut }: { onSignOut: () => void }) {
  const [d, setD] = useState<any>(null); const [err, setErr] = useState("");
  const load = useCallback(() => fetch("/api/admin/overview", { cache: "no-store" }).then(async (r) => { if (r.status === 404) return onSignOut(); const j = await r.json(); j.ok ? setD(j) : setErr(j.error || "Couldn't load."); }).catch(() => setErr("Couldn't load.")), [onSignOut]);
  useEffect(() => { load(); }, [load]);
  const out = async () => { await fetch("/api/admin/session", { method: "DELETE" }); onSignOut(); };
  if (!d) return <main className="p-8 text-muted">{err || "Loading…"}</main>;
  const money = (n: number) => `$${n.toFixed(2)}`;
  return (
    <main className="max-w-6xl mx-auto px-5 py-8">
      <header className="flex items-center gap-3 mb-6"><SebastianMark size={36} /><h1 className="font-serif text-3xl mr-auto">Sebastian admin</h1><button onClick={out} className="h-10 px-4 rounded-full border border-line text-[13.5px] inline-flex items-center gap-1.5"><LogOut className="w-4 h-4" />Sign out</button></header>
      <p className="text-[12.5px] text-muted mb-5">Your own Sebastian account is never limited in the app. Everything here is recorded in the admin log.</p>
      <section className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {[[Users, "Users", d.users, d.activity ? `${d.activity.today} active today` : undefined], [Crown, "Premium members", d.premium], [Wallet, "Revenue", `${money(d.revenue.thisMonth)} this month`, `${money(d.revenue.total)} in total · ${d.revenue.payments} payments`], [MessageSquareHeart, "Average rating", d.feedback.average ? `${d.feedback.average} / 5` : "No ratings yet", `${d.feedback.count} responses`]].map(([I, l, v, sub]: any) => (
          <div key={l} className={box}><p className="text-[12px] text-muted inline-flex items-center gap-1.5"><I className="w-4 h-4 text-gold" />{l}</p><p className="font-serif text-2xl mt-1">{v}</p>{sub && <p className="text-[11.5px] text-muted">{sub}</p>}</div>))}
      </section>
      {d.activity ? <Activity a={d.activity} /> : <p className="text-[12.5px] text-muted mt-5">Daily activity isn't available yet: run the migration 20261202000000_daily_activity.sql in Supabase.</p>}
      <Security rows={d.security} />
      <div className="grid lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] gap-5 mt-5 items-start">
        <section className={box} aria-label="Feedback">
          <h2 className="font-serif text-xl">Feedback</h2>
          {d.feedback.count > 0 && <div className="flex gap-3 text-[12px] text-muted mt-1">{d.feedback.distribution.map((n: number, i: number) => <span key={i}>{i + 1}★ {n}</span>)}</div>}
          {!d.recentFeedback.length ? <p className="text-[13px] text-muted mt-3">No feedback yet.</p> : (
            <ul className="mt-3 space-y-3 max-h-[70vh] overflow-y-auto pr-1">{d.recentFeedback.map((f: any) => (
              <li key={f.id} className="rounded-xl border border-line p-3 text-[13px]">
                <div className="flex items-center gap-2"><Stars n={f.rating} /><span className="text-muted text-[11.5px] ml-auto">{f.email} · {when(f.created_at)}</span></div>
                {[["Likes", f.liked], ["Doesn't like", f.disliked], ["Helped", f.helped], ["Didn't help", f.not_helped], ["Improve", f.improve]].filter(([, v]) => v).map(([k, v]) => <p key={k} className="mt-1.5"><b className="font-medium">{k}:</b> {v}</p>)}
              </li>))}</ul>)}
        </section>
        <div className="space-y-5">
          <UserLookup />
          <section className={box} aria-label="Payments"><h2 className="font-serif text-xl">Recent payments</h2>
            {!d.recentPayments.length ? <p className="text-[13px] text-muted mt-2">No payments yet.</p> : <ul className="mt-2 divide-y divide-line text-[13px]">{d.recentPayments.map((p: any) => <li key={p.ref} className="py-2 flex justify-between gap-3"><span>{when(p.confirmed_at)} · {p.provider}</span><b>{p.currency === "USD" ? "$" : p.currency + " "}{Number(p.amount).toFixed(2)}</b></li>)}</ul>}
          </section>
          <Config d={d} onSaved={load} />
        </div>
      </div>
    </main>
  );
}

function UserLookup() {
  const [q, setQ] = useState(""); const [r, setR] = useState<any>(null); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState("");
  const find = async () => { setBusy(true); setMsg(""); const j = await fetch(`/api/admin/users?email=${encodeURIComponent(q)}`, { cache: "no-store" }).then((x) => x.json()).catch(() => ({ ok: false })); setBusy(false); j.ok ? setR(j) : setMsg(j.error || "Couldn't search."); };
  const act = async (action: "grant" | "revoke", days?: number) => { const res = await fetch("/api/admin/premium", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ user_id: r.user.id, action, days }) }); setMsg(res.ok ? (action === "grant" ? `Premium granted for ${days} days.` : "Premium removed.") : "That didn't work."); find(); };
  const active = r?.entitlements?.find((e: any) => e.status === "active" && (!e.valid_until || Date.parse(e.valid_until) > Date.now()));
  return (
    <section className={box} aria-label="Find a user">
      <h2 className="font-serif text-xl">Find a user</h2>
      <div className="flex gap-2 mt-3"><input className={cx(input, "flex-1 min-w-0")} placeholder="name@example.com" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && find()} /><button onClick={find} className={btn} disabled={busy || !q}>{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}</button></div>
      {msg && <p className="text-[12.5px] mt-2">{msg}</p>}
      {r && !r.user && <p className="text-[13px] text-muted mt-3">No user with that email.</p>}
      {r?.user && (
        <div className="mt-3 text-[13px] space-y-2">
          <p><b>{r.user.email}</b><br /><span className="text-muted text-[12px]">Joined {when(r.user.created_at)}{r.user.last_sign_in_at ? ` · last signed in ${when(r.user.last_sign_in_at)}` : ""}</span></p>
          <p>{active ? <>Premium {active.valid_until ? `until ${when(active.valid_until)}` : "(no expiry)"} · {active.source}</> : "Free plan"}</p>
          {r.usage.length > 0 && <p className="text-muted text-[12px]">{r.usage.map((u: any) => `${u.feature}: ${u.used}${u.locked_until && Date.parse(u.locked_until) > Date.now() ? " (limit reached)" : ""}`).join(" · ")}</p>}
          <div className="flex flex-wrap gap-2"><button onClick={() => act("grant", 30)} className={btn}>Grant 30 days</button><button onClick={() => act("grant", 365)} className="h-10 px-4 rounded-full border border-line text-[13.5px]">Grant 1 year</button>{active && <button onClick={() => act("revoke")} className="h-10 px-4 rounded-full border border-line text-[13.5px] text-[#B42318]">Remove Premium</button>}</div>
        </div>
      )}
    </section>
  );
}

function Config({ d, onSaved }: { d: any; onSaved: () => void }) {
  const plan = d.plans.find((p: any) => p.id === "premium") || d.plans[0];
  const [price, setPrice] = useState(plan ? String(plan.price) : "20"); const [days, setDays] = useState(plan?.period_days ? String(plan.period_days) : "");
  const [lims, setLims] = useState(d.limits.map((l: any) => ({ ...l, free_quota: String(l.free_quota), premium_quota: l.premium_quota == null ? "" : String(l.premium_quota) })));
  const [msg, setMsg] = useState(""); const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true); setMsg("");
    const r = await fetch("/api/admin/config", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ plan: plan ? { id: plan.id, price: Number(price), period_days: days ? Number(days) : null } : undefined, limits: lims.map((l: any) => ({ feature: l.feature, free_quota: Number(l.free_quota), premium_quota: l.premium_quota === "" ? null : Number(l.premium_quota) })) }) });
    setBusy(false); setMsg(r.ok ? "Saved. Changes apply within a minute." : "Couldn't save. Check the numbers."); if (r.ok) onSaved();
  };
  return (
    <section className={box} aria-label="Price and limits">
      <h2 className="font-serif text-xl">Price and limits</h2>
      <div className="grid grid-cols-2 gap-2 mt-3 text-[12px]"><label>Premium price (USD)<input className={cx(input, "w-full mt-1")} type="number" min={0.5} step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} /></label><label>Days (empty = never expires)<input className={cx(input, "w-full mt-1")} type="number" min={1} value={days} onChange={(e) => setDays(e.target.value)} /></label></div>
      <table className="w-full mt-4 text-[12.5px]"><thead><tr className="text-muted text-left"><th className="font-normal pb-1">Feature</th><th className="font-normal pb-1">Free a day</th><th className="font-normal pb-1">Premium (empty = unlimited)</th></tr></thead>
        <tbody>{lims.map((l: any, i: number) => <tr key={l.feature}><td className="py-1">{l.label}</td>
          <td className="py-1 pr-2"><input className={cx(input, "w-full h-9")} type="number" min={0} value={l.free_quota} onChange={(e) => setLims(lims.map((x: any, j: number) => (j === i ? { ...x, free_quota: e.target.value } : x)))} /></td>
          <td className="py-1"><input className={cx(input, "w-full h-9")} type="number" min={0} value={l.premium_quota} onChange={(e) => setLims(lims.map((x: any, j: number) => (j === i ? { ...x, premium_quota: e.target.value } : x)))} /></td></tr>)}</tbody></table>
      <div className="flex items-center gap-3 mt-4"><button onClick={save} className={btn} disabled={busy}>{busy && <Loader2 className="w-4 h-4 animate-spin" />}Save</button>{msg && <span className="text-[12.5px]">{msg}</span>}</div>
    </section>
  );
}

const flag = (cc: string) => (/^[A-Z]{2}$/.test(cc) ? String.fromCodePoint(...cc.split("").map((c) => 0x1f1a5 + c.charCodeAt(0))) : "🌐");
const countryName = (cc: string) => { try { return cc === "??" ? "Unknown (local or private network)" : new Intl.DisplayNames(["en"], { type: "region" }).of(cc) || cc; } catch { return cc; } };

/** Daily active users (signed-in people who used Sebastian that day) and their countries. */
function Activity({ a }: { a: { daily: { day: string; users: number }[]; today: number; last7: number; last30: number; countries: { country: string; users: number }[] } }) {
  const max = Math.max(1, ...a.daily.map((x) => x.users));
  const total = a.countries.reduce((n, c) => n + c.users, 0) || 1;
  const W = 600, H = 140, bw = W / a.daily.length;
  return (
    <section className="grid lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] gap-5 mt-5 items-start" aria-label="Daily active users">
      <div className={box}>
        <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1">
          <h2 className="font-serif text-xl mr-auto">Daily active users</h2>
          <span className="text-[12.5px] text-muted">Today <b className="text-ink">{a.today}</b></span>
          <span className="text-[12.5px] text-muted">Last 7 days <b className="text-ink">{a.last7}</b></span>
          <span className="text-[12.5px] text-muted">Last 30 days <b className="text-ink">{a.last30}</b></span>
        </div>
        <svg viewBox={`0 0 ${W} ${H + 18}`} className="w-full mt-4" role="img" aria-label={`Daily active users over the last ${a.daily.length} days`}>
          {a.daily.map((x, i) => { const h = (x.users / max) * H; return (
            <g key={x.day}><rect x={i * bw + 2} y={H - h} width={bw - 4} height={Math.max(h, x.users ? 2 : 0)} rx={3} className="fill-gold"><title>{`${new Date(x.day).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}: ${x.users} user${x.users === 1 ? "" : "s"}`}</title></rect>
              {i % 5 === 0 && <text x={i === 0 ? 0 : i * bw + bw / 2} y={H + 14} textAnchor={i === 0 ? "start" : "middle"} className="fill-current text-muted" fontSize="10">{new Date(x.day).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</text>}</g>); })}
        </svg>
        <p className="text-[11.5px] text-muted mt-2">Signed-in people who used Sebastian each day (UTC), counted once per day. Vercel Analytics counts all visitors, including people who never sign in, so its numbers are usually higher. <a href="https://vercel.com/dashboard" target="_blank" rel="noopener noreferrer" className="underline">Open Vercel Analytics</a></p>
      </div>
      <div className={box}>
        <h2 className="font-serif text-xl">Countries <span className="text-[12px] text-muted font-sans">last 30 days</span></h2>
        {!a.countries.length ? <p className="text-[13px] text-muted mt-2">No activity recorded yet.</p> : (
          <ul className="mt-3 space-y-2">{a.countries.map((c) => (
            <li key={c.country} className="text-[13px]">
              <div className="flex justify-between gap-3"><span>{flag(c.country)} {countryName(c.country)}</span><span className="text-muted">{c.users} · {Math.round((c.users / total) * 100)}%</span></div>
              <div className="h-1.5 rounded-full bg-cream mt-1 overflow-hidden"><div className="h-full rounded-full bg-ink" style={{ width: `${(c.users / total) * 100}%` }} /></div>
            </li>))}</ul>)}
      </div>
    </section>
  );
}

const SEV: Record<string, string> = { critical: "bg-[#B42318] text-white", high: "bg-[#FDE8E8] text-[#B42318]", medium: "bg-[#FEF3C7] text-[#92400E]" };
/** Safety incidents the AI gateway caught (most recent first). */
function Security({ rows }: { rows: any[] | null }) {
  const [all, setAll] = useState(false);
  if (rows === null) return <p className="text-[12.5px] text-muted mt-5">Security events aren't available yet: run the migration 20261205000000_security.sql in Supabase.</p>;
  const day = rows.filter((r) => Date.now() - Date.parse(r.created_at) < 86400000);
  const shown = all ? rows : rows.slice(0, 6);
  return (
    <section className={cx(box, "mt-5")} aria-label="Security">
      <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1"><h2 className="font-serif text-xl mr-auto">Security</h2>
        <span className="text-[12.5px] text-muted">Last 24 hours <b className="text-ink">{day.length}</b></span>
        <span className="text-[12.5px] text-muted">Critical <b className="text-ink">{rows.filter((r) => r.severity === "critical").length}</b></span></div>
      {!rows.length ? <p className="text-[13px] text-muted mt-2">No incidents. Sebastian's safety checks haven't had to step in.</p> : (
        <ul className="mt-3 space-y-2">{shown.map((r) => (
          <li key={r.id} className="rounded-xl border border-line p-3 text-[13px]">
            <div className="flex flex-wrap items-center gap-2"><span className={cx("text-[10.5px] uppercase tracking-wide rounded-full px-2 py-0.5", SEV[r.severity])}>{r.severity}</span>
              <b className="font-medium">{String(r.category).replace(/_/g, " ")}</b><span className="text-muted">· {r.action}{r.emailed ? " · emailed" : ""}</span>
              <span className="text-muted text-[11.5px] ml-auto">{r.email || "unknown"} · {r.route || "-"} · {when(r.created_at)}</span></div>
            {r.excerpt && <p className="mt-1.5 text-ink/80 break-words">"{r.excerpt}"</p>}
          </li>))}</ul>)}
      {rows.length > 6 && <button onClick={() => setAll(!all)} className="mt-3 text-[12.5px] underline">{all ? "Show fewer" : `Show all ${rows.length}`}</button>}
    </section>
  );
}
