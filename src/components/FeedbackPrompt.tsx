"use client";
import { useEffect, useState } from "react";
import { Star, Loader2 } from "lucide-react";
import { usePathname } from "next/navigation";
import { Modal } from "./ui/Modal";
import { Button } from "./ui/Button";
import { toast } from "./ui/Toast";
import { useAccount, useData } from "@/lib/store";
import { cx } from "@/lib/util";

const K = { visits: "seb-fb-visits", first: "seb-fb-first", next: "seb-fb-next" };
const DAY = 86400000;
const QUESTIONS: [string, string, string][] = [
  ["liked", "What do you like about Sebastian?", "For example, a feature you enjoy"],
  ["disliked", "What don't you like?", "Anything frustrating or confusing"],
  ["helped", "What has helped you?", "Something Sebastian made easier"],
  ["not_helped", "What hasn't helped?", "Something that didn't work for you"],
  ["improve", "Where should Sebastian improve?", "Ideas, missing features, fixes"],
];

/** Asks for feedback now and then (after a few visits over a couple of days), or when opened from Settings. */
export function FeedbackPrompt() {
  const acc = useAccount(); const d = useData(); const path = usePathname();
  const [open, setOpen] = useState(false);
  const [rating, setRating] = useState(0); const [hover, setHover] = useState(0);
  const [f, setF] = useState<Record<string, string>>({}); const [busy, setBusy] = useState(false);
  const whenFree = (fn: () => void) => { const go = () => (document.querySelector('[role="dialog"][aria-modal="true"]') ? setTimeout(go, 4000) : fn()); go(); };

  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener("sebastian-open-feedback", show);
    return () => window.removeEventListener("sebastian-open-feedback", show);
  }, []);
  useEffect(() => {
    if (!acc || !d.prefs.onboarded) return;
    try {
      const now = Date.now();
      const visits = Number(localStorage.getItem(K.visits) || 0) + 1; localStorage.setItem(K.visits, String(visits));
      const first = Number(localStorage.getItem(K.first) || now); if (!localStorage.getItem(K.first)) localStorage.setItem(K.first, String(now));
      const next = Number(localStorage.getItem(K.next) || 0);
      if (visits >= 4 && now - first >= 2 * DAY && now >= next) { const t = setTimeout(() => whenFree(() => setOpen(true)), 20000); return () => clearTimeout(t); }
    } catch {}
  }, [acc?.id, d.prefs.onboarded]); // eslint-disable-line react-hooks/exhaustive-deps

  const later = (days: number) => { try { localStorage.setItem(K.next, String(Date.now() + days * DAY)); } catch {} };
  const close = () => { setOpen(false); later(14); };
  const send = async () => {
    if (!rating) return toast.error("Please choose a star rating.");
    setBusy(true);
    const r = await fetch("/api/feedback", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ rating, ...f, page: path }) }).then((x) => x.json()).catch(() => ({ ok: false }));
    setBusy(false);
    if (!r.ok) return toast.error(r.error || "Your feedback couldn't be sent. Please try again.");
    later(90); setOpen(false); setRating(0); setF({});
    toast.success("Thank you. Your feedback helps make Sebastian better.");
  };
  if (!open) return null;
  const shown = hover || rating;
  return (
    <Modal open onClose={close} title="How is Sebastian doing?">
      <p className="text-[13.5px] text-muted">Your thoughts help us improve. It takes a minute, and every answer is read.</p>
      <div className="mt-4">
        <p className="text-[13px] font-medium" id="rating-label">Your rating</p>
        <div className="flex gap-1 mt-1.5" role="radiogroup" aria-labelledby="rating-label" onMouseLeave={() => setHover(0)}>
          {[1, 2, 3, 4, 5].map((n) => (
            <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={`${n} star${n > 1 ? "s" : ""}`} onClick={() => setRating(n)} onMouseEnter={() => setHover(n)} className="p-1 rounded-lg focus:outline-none focus:ring-2 focus:ring-gold">
              <Star className={cx("w-8 h-8 transition-colors", n <= shown ? "fill-gold text-gold" : "text-line")} />
            </button>
          ))}
          {shown > 0 && <span className="self-center text-[13px] text-muted ml-2">{["", "Poor", "Fair", "Good", "Very good", "Excellent"][shown]}</span>}
        </div>
      </div>
      <div className="grid sm:grid-cols-2 gap-3 mt-4">
        {QUESTIONS.map(([k, label, ph], i) => (
          <label key={k} className={cx("block", i === QUESTIONS.length - 1 && "sm:col-span-2")}>
            <span className="text-[12.5px] text-muted">{label}</span>
            <textarea value={f[k] || ""} onChange={(e) => setF({ ...f, [k]: e.target.value })} placeholder={ph} maxLength={1000} rows={2}
              className="mt-1 w-full px-3 py-2 rounded-xl border border-line bg-canvas text-base md:text-[13.5px] outline-none focus:border-gold resize-none" />
          </label>
        ))}
      </div>
      <div className="flex justify-end gap-2 mt-5">
        <Button variant="ghost" onClick={close}>Not now</Button>
        <Button onClick={send} disabled={busy || !rating}>{busy && <Loader2 className="w-4 h-4 animate-spin" />}Send feedback</Button>
      </div>
    </Modal>
  );
}
