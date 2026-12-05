"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Pause, Play, Square, Hand, Undo2, Minus, ListChecks, Lock, Loader2, ShieldCheck, ArrowUp, CornerDownLeft, ChevronsDown, ChevronsUp, X } from "lucide-react";
import { api } from "@/lib/api";
import { cx } from "@/lib/util";
import { toast } from "../ui/Toast";
import { SebastianMark } from "../SebastianMark";
import { StateBadge, Timeline } from "./parts";

const WORKING = ["created", "executing", "approved", "completing"];
const ENDED = ["completed", "cancelled", "failed"];
export type SessionNote = { key: string; kind: "approval" | "question" | "human" | "done" | "stopped"; text: string };

/**
 * The live session: what Sebastian sees in the browser, what he's doing, and the moments that need the user
 * (questions, approvals, human checks). It keeps the session moving one step at a time while it's working.
 */
export function SessionWindow({ sref, onNote, onMinimise, onClose }: { sref: string; onNote: (n: SessionNote) => void; onMinimise: () => void; onClose: () => void }) {
  const [d, setD] = useState<any>(null);
  const [frame, setFrame] = useState<string | null>(null);
  const [busy, setBusy] = useState("");
  const [answer, setAnswer] = useState("");
  const [typed, setTyped] = useState("");
  const [showSteps, setShowSteps] = useState(false);
  const [lost, setLost] = useState(false);
  const frameAt = useRef<string | null>(null);
  const alive = useRef(true);
  const notified = useRef<Set<string>>(new Set());

  const apply = useCallback((r: any) => {
    if (!r?.ok) return;
    setD(r); setLost(false);
    const at = r.browser?.frame_at;
    if (at && at !== frameAt.current) {
      frameAt.current = at;
      api<any>(`/api/concierge/sessions/${sref}/frame`, undefined, "GET").then((f) => { if (f.ok && f.frame && alive.current) setFrame(f.frame); });
    }
  }, [sref]);

  // Drive the session: one step at a time while Sebastian is working; a quiet check while waiting for the user.
  // One loop per window: the latest state is read from a ref, so a re-render never starts a second loop.
  const latestD = useRef<any>(null);
  latestD.current = d;
  useEffect(() => {
    alive.current = true;
    let stopped = false, t: any;
    const tick = async () => {
      const cur = latestD.current;
      const working = !cur || (WORKING.includes(cur.session.state) && !cur.session.paused_at);
      const r = await api<any>(`/api/concierge/sessions/${sref}${working ? "/advance" : ""}`, working ? {} : undefined, working ? "POST" : "GET");
      if (stopped) return;
      if (r.ok) apply(r); else setLost(true);
      const st = r.ok ? r.session : cur?.session;
      if (st && ENDED.includes(st.state)) return;
      t = setTimeout(tick, !r.ok ? 4000 : st && WORKING.includes(st.state) && !st.paused_at ? 250 : 2000);
    };
    tick();
    return () => { stopped = true; alive.current = false; clearTimeout(t); };
  }, [sref, apply]);

  // Tell the chat about moments that need the user, once each.
  useEffect(() => {
    if (!d) return;
    const s = d.session, b = d.browser || {};
    const pending = (d.approvals || []).find((a: any) => a.status === "pending");
    const note = (n: SessionNote) => { if (!notified.current.has(n.key)) { notified.current.add(n.key); onNote(n); } };
    if (pending) note({ key: `a-${pending.id}`, kind: "approval", text: `I need your approval before I go further: ${pending.target_summary}. Nothing has been pressed yet.` });
    if (s.state === "awaiting_clarification" && b.question) note({ key: `q-${s.version}`, kind: "question", text: b.question });
    if (s.state === "needs_attention" && b.human) note({ key: `h-${s.version}`, kind: "human", text: `${b.human.reason} Please take control in the session window, then hand back.` });
    if (s.state === "completed") note({ key: "done", kind: "done", text: b.final || "Done." });
    if (s.state === "cancelled") note({ key: "stopped", kind: "stopped", text: "I've stopped the session. Nothing further was done." });
  }, [d, onNote]);

  const post = async (path: string, body: any, key: string) => {
    setBusy(key);
    const r = await api<any>(`/api/concierge/sessions/${sref}${path}`, body);
    setBusy("");
    if (r.ok) { if (r.session) apply(r); return r; }
    toast.error(r.error || "That didn't work.");
    return null;
  };
  const control = (action: string) => post("/control", { action }, action);
  const input = async (body: any) => { const r = await api<any>(`/api/concierge/sessions/${sref}/input`, body); if (!r.ok) toast.error(r.error || "That didn't reach the browser."); else { const g = await api<any>(`/api/concierge/sessions/${sref}`, undefined, "GET"); apply(g); } };

  if (!d) return (
    <section aria-label="Live session" className="rounded-[26px] border border-line bg-paper p-5 flex items-center gap-3 text-[14px]">
      <Loader2 className="w-4 h-4 animate-spin text-gold" />Opening a live session…
    </section>
  );

  const s = d.session, b = d.browser || {};
  const pending = (d.approvals || []).find((a: any) => a.status === "pending");
  const ended = ENDED.includes(s.state);
  const working = WORKING.includes(s.state) && !s.paused_at;
  const userCtl = !!b.user_control;
  const latest = [...(d.events || [])].reverse().find((e: any) => e.result_summary)?.result_summary || "Starting";
  const needsHuman = s.state === "needs_attention";
  const local = b.provider === "local";

  const onFrameClick = (e: React.MouseEvent<HTMLImageElement>) => {
    if (!userCtl || !local) return;
    const r = e.currentTarget.getBoundingClientRect();
    input({ kind: "click", x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height });
  };

  return (
    <section aria-label="Live session" className="rounded-[26px] border border-line bg-paper shadow-halo overflow-hidden animate-fadeUp">
      <header className="flex items-center gap-3 flex-wrap px-4 pt-4 pb-3">
        <SebastianMark size={34} state={working ? "thinking" : "idle"} />
        <div className="flex-1 min-w-[160px]">
          <p className="text-[10.5px] uppercase tracking-[.16em] text-muted">Live session · {s.public_session_ref}</p>
          <h2 className="font-serif text-[1.15rem] leading-tight truncate" title={s.task_title}>{s.task_title}</h2>
        </div>
        <StateBadge state={userCtl ? "awaiting_selection" : s.state} small />
        {!ended && !userCtl && (s.paused_at
          ? <button onClick={() => control("resume")} className="h-9 px-3.5 rounded-pill border border-line text-[13px] inline-flex items-center gap-1.5 hover:bg-cream"><Play className="w-3.5 h-3.5" />Resume</button>
          : <button onClick={() => control("pause")} className="h-9 px-3.5 rounded-pill border border-line text-[13px] inline-flex items-center gap-1.5 hover:bg-cream"><Pause className="w-3.5 h-3.5" />Pause</button>)}
        {!ended && (userCtl
          ? <button onClick={() => control("handback")} className="h-9 px-3.5 rounded-pill bg-ink text-white text-[13px] inline-flex items-center gap-1.5"><Undo2 className="w-3.5 h-3.5" />Hand back</button>
          : <button onClick={() => control("takeover")} className="h-9 px-3.5 rounded-pill border border-line text-[13px] inline-flex items-center gap-1.5 hover:bg-cream"><Hand className="w-3.5 h-3.5" />Take control</button>)}
        {!ended && <button onClick={() => confirm("Stop this session? Sebastian won't do anything further.") && control("stop")} className="h-9 px-3.5 rounded-pill border border-line text-[13px] inline-flex items-center gap-1.5 hover:bg-cream"><Square className="w-3 h-3" />Stop</button>}
        <button onClick={ended ? onClose : onMinimise} aria-label={ended ? "Close session" : "Minimise session"} className="w-9 h-9 rounded-full border border-line inline-flex items-center justify-center hover:bg-cream">{ended ? <X className="w-4 h-4" /> : <Minus className="w-4 h-4" />}</button>
      </header>

      {/* The browser */}
      <div className="mx-4 rounded-2xl overflow-hidden border border-line bg-[#f1f3f4]">
        <div className="flex items-center gap-2 px-3 py-2 bg-[#e8eaed]">
          <span className="flex gap-1.5" aria-hidden><span className="w-2.5 h-2.5 rounded-full bg-[#c9c9c9]" /><span className="w-2.5 h-2.5 rounded-full bg-[#c9c9c9]" /><span className="w-2.5 h-2.5 rounded-full bg-[#c9c9c9]" /></span>
          <div className="flex-1 min-w-0 h-7 rounded-full bg-white flex items-center gap-2 px-3 text-[12.5px] text-[#3c4043]"><Lock className="w-3 h-3 text-[#5f6368] shrink-0" /><span className="truncate">{b.url || "about:blank"}</span></div>
        </div>
        <div className={cx("relative bg-white aspect-[16/10]", userCtl && "ring-[3px] ring-inset ring-gold")}>
          {b.live_url ? (
            <iframe src={b.live_url} title="Live view of Sebastian's browser" className={cx("absolute inset-0 w-full h-full", !userCtl && "pointer-events-none")} sandbox="allow-same-origin allow-scripts" allow="clipboard-read; clipboard-write" />
          ) : frame ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={frame} alt={`What Sebastian's browser is showing${b.url ? `: ${b.url}` : ""}`} onClick={onFrameClick} className={cx("absolute inset-0 w-full h-full object-contain object-top", userCtl && local && "cursor-pointer")} />
          ) : (
            <div className="absolute inset-0 flex items-center justify-center gap-2 text-[13px] text-[#5f6368]"><Loader2 className="w-4 h-4 animate-spin text-gold" />Starting a secure browser for this task…</div>
          )}
          {working && !userCtl && <span className="absolute left-3 bottom-3 inline-flex items-center gap-1.5 bg-ink/85 text-white text-[11.5px] px-2.5 py-1 rounded-full"><span className="w-1.5 h-1.5 rounded-full bg-gold animate-pulse" />Sebastian is working</span>}
          {userCtl && <span className="absolute left-1/2 -translate-x-1/2 top-2 bg-gold text-white text-[12px] font-medium px-3 py-1 rounded-full pointer-events-none">You're in control</span>}
          {s.paused_at && !userCtl && <div className="absolute inset-0 bg-white/55 flex items-center justify-center"><span className="bg-ink text-white text-[13px] px-4 py-2 rounded-full">Paused · nothing happens until you resume</span></div>}
          {showSteps && (
            <div role="dialog" aria-label="Task progress" className="absolute inset-3 rounded-2xl bg-paper shadow-lift p-4 overflow-y-auto">
              <div className="flex items-center justify-between mb-2"><span className="font-medium">Task progress</span><button onClick={() => setShowSteps(false)} aria-label="Close task progress" className="w-8 h-8 rounded-full hover:bg-cream inline-flex items-center justify-center"><X className="w-4 h-4" /></button></div>
              <Timeline events={d.events} />
            </div>
          )}
        </div>
        {userCtl && local && (
          <form onSubmit={(e) => { e.preventDefault(); if (typed) { input({ kind: "type", text: typed }); setTyped(""); } }} className="flex flex-wrap items-center gap-2 px-3 py-2 bg-[#e8eaed]">
            <label htmlFor="sess-type" className="sr-only">Type into the page</label>
            <input id="sess-type" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Click the page, then type here" autoComplete="off" className="flex-1 min-w-[160px] h-9 px-3 rounded-full border border-line bg-white text-[13px]" />
            <button className="h-9 px-3 rounded-full bg-ink text-white text-[12.5px]">Type</button>
            <button type="button" onClick={() => input({ kind: "key", key: "Enter" })} className="h-9 px-3 rounded-full border border-line bg-white text-[12.5px] inline-flex items-center gap-1"><CornerDownLeft className="w-3.5 h-3.5" />Enter</button>
            <button type="button" onClick={() => input({ kind: "key", key: "Backspace" })} className="h-9 px-3 rounded-full border border-line bg-white text-[12.5px]">Delete</button>
            <button type="button" aria-label="Scroll up" onClick={() => input({ kind: "scroll", dy: -500 })} className="w-9 h-9 rounded-full border border-line bg-white inline-flex items-center justify-center"><ChevronsUp className="w-4 h-4" /></button>
            <button type="button" aria-label="Scroll down" onClick={() => input({ kind: "scroll", dy: 500 })} className="w-9 h-9 rounded-full border border-line bg-white inline-flex items-center justify-center"><ChevronsDown className="w-4 h-4" /></button>
          </form>
        )}
      </div>

      <div className="px-4 py-4 space-y-3">
        {lost && <p className="text-[13px] rounded-xl bg-[#FEF3C7] text-[#92400E] px-3 py-2">Connection interrupted — checking session status…</p>}

        {pending && s.state === "awaiting_approval" && <Approval a={pending} busy={busy} onDecide={(dec, reason) => post(`/approvals/${pending.id}`, { decision: dec, reason }, dec)} />}

        {s.state === "awaiting_clarification" && b.question && (
          <form onSubmit={(e) => { e.preventDefault(); if (answer.trim()) post("/answer", { answer }, "answer").then((r) => r && setAnswer("")); }} className="rounded-2xl border border-gold/60 bg-cream/50 p-3.5">
            <p className="text-[11px] uppercase tracking-[.14em] text-gold mb-1">Sebastian asks</p>
            <p className="text-[14px] mb-2.5">{b.question}</p>
            <div className="flex gap-2"><label htmlFor="sess-answer" className="sr-only">Your answer</label><input id="sess-answer" value={answer} onChange={(e) => setAnswer(e.target.value)} className="flex-1 min-w-0 h-10 px-3 rounded-xl border border-line bg-paper text-base md:text-[14px]" placeholder="Your answer" />
              <button disabled={!answer.trim() || busy === "answer"} aria-label="Send answer" className="w-10 h-10 rounded-full bg-gold text-white inline-flex items-center justify-center disabled:opacity-40"><ArrowUp className="w-4 h-4" /></button></div>
          </form>
        )}

        {needsHuman && !userCtl && (
          <div className="rounded-2xl border border-gold/60 bg-cream/50 p-3.5 flex flex-wrap items-center gap-3">
            <Hand className="w-5 h-5 text-gold shrink-0" />
            <p className="flex-1 min-w-[200px] text-[13.5px]">{b.human?.reason || latest} {b.human?.kind === "payment" ? "Sebastian never types card details." : b.human?.kind === "login" ? "Sebastian never types passwords." : b.human?.kind === "captcha" ? "Sebastian doesn't solve these checks." : ""}</p>
            <button onClick={() => control("takeover")} className="h-10 px-4 rounded-pill bg-ink text-white text-[13px]">Take control</button>
            <button onClick={() => control("handback")} className="h-10 px-4 rounded-pill border border-line text-[13px]">Carry on</button>
          </div>
        )}
        {userCtl && <p className="rounded-2xl bg-cream/60 border border-line px-3.5 py-2.5 text-[13px]">{local ? "Click on the picture of the page to click there, and use the box below it to type." : "Use the live view above as you would a normal browser."} Sebastian is waiting, not acting. Press <b className="font-medium">Hand back</b> when you're done.</p>}

        {s.state === "completed" && b.final && (
          <div className="rounded-2xl border border-[#3FA66B]/50 bg-[#EEF7F1] p-4 text-[14px] whitespace-pre-line"><p className="text-[11px] uppercase tracking-[.14em] text-[#2F7A52] mb-1">Done</p>{b.final}</div>
        )}

        <div className="flex items-center gap-2 flex-wrap">
          <div role="status" aria-live="polite" className="flex-1 min-w-[200px] flex items-center gap-2 px-3.5 py-2.5 rounded-pill bg-cream/60 border border-line text-[13px]">
            {working && !userCtl ? <Loader2 className="w-3.5 h-3.5 animate-spin text-gold shrink-0" /> : <ShieldCheck className="w-3.5 h-3.5 text-gold shrink-0" />}
            <span className="truncate">{userCtl ? "You're in control. Sebastian is waiting." : s.paused_at ? "Paused." : latest}</span>
          </div>
          <span className="text-[12px] text-muted">{b.steps ? `${b.steps} step${b.steps === 1 ? "" : "s"}` : ""}</span>
          <button onClick={() => setShowSteps((x) => !x)} className="h-9 px-3.5 rounded-pill border border-line text-[13px] inline-flex items-center gap-1.5 hover:bg-cream"><ListChecks className="w-3.5 h-3.5" />Task progress</button>
        </div>
      </div>
    </section>
  );
}

/** Everything Sebastian filled in, and the exact final step, for the user's say. */
function Approval({ a, busy, onDecide }: { a: any; busy: string; onDecide: (d: "approve" | "reject", reason?: string) => void }) {
  const sn = a.action_snapshot || {};
  const cal = sn.kind === "calendar";
  return (
    <div className="rounded-2xl border-2 border-gold bg-paper p-4">
      <p className="text-[11px] uppercase tracking-[.14em] text-gold">Your approval · {a.risk_level === "R3" ? "money or a booking" : "an action for you"}</p>
      <p className="font-serif text-[1.25rem] mt-1">{a.target_summary}</p>
      {cal ? (
        <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 mt-3 text-[13px]">
          <div><dt className="text-muted text-[11.5px]">What</dt><dd>{sn.event?.title}</dd></div>
          <div><dt className="text-muted text-[11.5px]">When</dt><dd>{new Date(sn.event?.start).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</dd></div>
          {sn.event?.location && <div className="col-span-2"><dt className="text-muted text-[11.5px]">Where</dt><dd>{sn.event.location}</dd></div>}
        </dl>
      ) : (
        <>
          <p className="text-[12.5px] text-muted mt-1">On {a.provider_name}. Sebastian will press <b className="font-medium text-ink">"{sn.button}"</b> only if the page hasn't changed.</p>
          {sn.details?.length > 0 && <ul className="mt-2 text-[13px] list-disc pl-5 space-y-0.5">{sn.details.map((x: string, i: number) => <li key={i}>{x}</li>)}</ul>}
          {sn.fields?.length > 0 && (
            <div className="mt-3"><p className="text-[12px] text-muted mb-1">What Sebastian filled in</p>
              <dl className="grid sm:grid-cols-2 gap-x-4 gap-y-1.5 text-[13px]">{sn.fields.map((f: any, i: number) => <div key={i}><dt className="text-muted text-[11.5px]">{f.label}</dt><dd className="break-words">{f.value}</dd></div>)}</dl>
            </div>
          )}
        </>
      )}
      <div className="flex flex-wrap gap-2 mt-4">
        <button onClick={() => onDecide("approve")} disabled={!!busy} className="h-10 px-5 rounded-pill bg-ink text-white text-[13.5px] inline-flex items-center gap-2 disabled:opacity-50">{busy === "approve" && <Loader2 className="w-4 h-4 animate-spin" />}{cal ? "Add to my calendar" : "Approve"}</button>
        <button onClick={() => onDecide("reject", "Not this one")} disabled={!!busy} className="h-10 px-5 rounded-pill border border-line text-[13.5px] disabled:opacity-50">Not now</button>
      </div>
    </div>
  );
}
