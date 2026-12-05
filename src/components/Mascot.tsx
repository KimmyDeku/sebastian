"use client";
import { useEffect, useRef, useState } from "react";
import { create } from "zustand";
import { cx } from "@/lib/util";

/** "Follow my mouse": remembered on this device. Off by default for people who prefer less motion. */
const KEY = "sebastian-mascot-follow";
const initial = () => {
  try {
    const v = localStorage.getItem(KEY);
    if (v) return v === "on";
    return !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch { return true; }
};
export const useMascot = create<{ follow: boolean; ready: boolean; init: () => void; setFollow: (on: boolean) => void }>((set) => ({
  follow: true,
  ready: false,
  init: () => set({ follow: initial(), ready: true }),
  setFollow: (on) => { try { localStorage.setItem(KEY, on ? "on" : "off"); } catch {} set({ follow: on }); },
}));

export type MascotMood = "idle" | "thinking" | "happy";

/**
 * Sebastian's mascot. With "Follow my mouse" on, his eyes and body turn to face the pointer,
 * and he lights up when it comes close or hovers over him.
 */
export function Mascot({ size = 160, mood = "idle", className, label = "Sebastian" }: { size?: number; mood?: MascotMood; className?: string; label?: string }) {
  const { follow, ready, init } = useMascot();
  useEffect(() => { if (!ready) init(); }, [ready, init]);
  const box = useRef<HTMLSpanElement>(null);
  const body = useRef<SVGGElement>(null);
  const face = useRef<SVGGElement>(null);
  const pupils = useRef<SVGGElement[]>([]);
  const [excited, setExcited] = useState(false);
  const [blink, setBlink] = useState(false);

  // Blink now and then.
  useEffect(() => {
    let t: any;
    const next = () => { t = setTimeout(() => { setBlink(true); setTimeout(() => setBlink(false), 140); next(); }, 2800 + Math.random() * 3200); };
    next();
    return () => clearTimeout(t);
  }, []);

  // Face the pointer.
  useEffect(() => {
    const reset = () => {
      body.current?.style.setProperty("transform", "none");
      face.current?.style.setProperty("transform", "none");
      pupils.current.forEach((p) => p?.style.setProperty("transform", mood === "thinking" ? "translate(3px,-6px)" : "none"));
      setExcited(false);
    };
    if (!follow) { reset(); return; }
    let raf = 0, px = 0, py = 0;
    const apply = () => {
      raf = 0;
      const el = box.current; if (!el) return;
      const r = el.getBoundingClientRect();
      const cx0 = r.left + r.width / 2, cy0 = r.top + r.height * 0.45;
      const dx = px - cx0, dy = py - cy0;
      const dist = Math.hypot(dx, dy) || 1;
      const reach = Math.min(1, dist / 260);
      const ux = (dx / dist) * reach, uy = (dy / dist) * reach;
      pupils.current.forEach((p) => p?.style.setProperty("transform", `translate(${ux * 7}px, ${uy * 6}px)`));
      face.current?.style.setProperty("transform", `translate(${ux * 7}px, ${uy * 5}px)`);
      body.current?.style.setProperty("transform", `rotate(${ux * 7}deg) translateY(${Math.min(0, uy * 3)}px)`);
      setExcited(dist < Math.max(220, r.width * 1.4));
    };
    const move = (e: PointerEvent) => { px = e.clientX; py = e.clientY; if (!raf) raf = requestAnimationFrame(apply); };
    const leave = () => reset();
    window.addEventListener("pointermove", move, { passive: true });
    document.addEventListener("pointerleave", leave);
    return () => { window.removeEventListener("pointermove", move); document.removeEventListener("pointerleave", leave); cancelAnimationFrame(raf); };
  }, [follow, mood]);

  const lit = follow && excited;
  const id = useRef(`m${Math.random().toString(36).slice(2, 8)}`).current;
  return (
    <span ref={box} role="img" aria-label={label} className={cx("relative inline-block shrink-0 select-none", className)} style={{ width: size, height: size }}>
      <span aria-hidden className={cx("absolute inset-[12%] rounded-full blur-2xl transition-opacity duration-300", lit ? "opacity-100" : "opacity-0")} style={{ background: "radial-gradient(circle, rgba(184,130,58,.55), rgba(110,176,236,.35) 55%, transparent 70%)" }} />
      <svg viewBox="0 0 200 200" width={size} height={size} className={cx("relative overflow-visible", mood === "thinking" && "animate-floaty", lit && "mascot-hop")} aria-hidden>
        <defs>
          <radialGradient id={`${id}b`} cx="38%" cy="28%" r="80%">
            <stop offset="0%" stopColor={lit ? "#E4F2FF" : "#D7ECFD"} />
            <stop offset="55%" stopColor={lit ? "#8CC6F4" : "#93C6F0"} />
            <stop offset="100%" stopColor="#4C97E2" />
          </radialGradient>
          <linearGradient id={`${id}f`} x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#6FB2EE" /><stop offset="100%" stopColor="#3F86D6" /></linearGradient>
        </defs>
        <ellipse cx="100" cy="190" rx="58" ry="6" fill="#1B2A55" opacity=".12" />
        <g ref={body} style={{ transformOrigin: "100px 182px", transition: "transform .25s ease-out" }}>
          <ellipse cx="74" cy="178" rx="18" ry="11" fill={`url(#${id}f)`} />
          <ellipse cx="126" cy="178" rx="18" ry="11" fill={`url(#${id}f)`} />
          <path d="M100 20 C152 20 182 70 183 118 C184 160 150 182 100 182 C50 182 16 160 17 118 C18 70 48 20 100 20 Z" fill={`url(#${id}b)`} />
          <ellipse cx="72" cy="52" rx="26" ry="14" fill="#fff" opacity=".35" transform="rotate(-24 72 52)" />
          <g ref={face} style={{ transition: "transform .2s ease-out" }}>
            {[72, 128].map((x, i) => (
              <g key={x}>
                <ellipse cx={x} cy="88" rx={lit ? 21 : 19} ry={blink ? 2 : lit ? 22 : 20} fill="#fff" style={{ transition: "all .15s" }} />
                {!blink && (
                  <g ref={(el) => { if (el) pupils.current[i] = el; }} style={{ transition: "transform .12s ease-out" }}>
                    <circle cx={x} cy="90" r={lit ? 13 : 12} fill="#14244F" />
                    <circle cx={x + 4} cy="84" r="4.2" fill="#fff" />
                  </g>
                )}
              </g>
            ))}
            {lit && <><ellipse cx="52" cy="112" rx="10" ry="5" fill="#F48FA4" opacity=".45" /><ellipse cx="148" cy="112" rx="10" ry="5" fill="#F48FA4" opacity=".45" /></>}
            {lit || mood === "happy"
              ? <path d="M86 108 Q100 128 114 108 Z" fill="#1E2550" />
              : <path d="M91 109 Q100 121 109 109 Z" fill="#1E2550" />}
            <ellipse cx="100" cy={lit || mood === "happy" ? 119 : 116} rx="6" ry="3.2" fill="#E9707F" />
            <path d="M62 136 Q100 152 138 136 L122 160 L104 150 L100 156 L96 150 L78 160 Z" fill="#fff" />
            <path d="M100 146 L76 134 Q70 146 76 158 Z" fill="#141414" />
            <path d="M100 146 L124 134 Q130 146 124 158 Z" fill="#141414" />
            <rect x="93" y="139" width="14" height="14" rx="4" fill="#202020" />
          </g>
        </g>
      </svg>
    </span>
  );
}

/** The on/off switch for "Follow my mouse". */
export function MascotToggle({ className }: { className?: string }) {
  const { follow, setFollow, ready, init } = useMascot();
  useEffect(() => { if (!ready) init(); }, [ready, init]);
  return (
    <div className={cx("inline-flex items-center gap-2.5 text-[12.5px]", className)}>
      <span aria-hidden>Follow my mouse</span>
      <button type="button" role="switch" aria-checked={follow} aria-label="Sebastian follows my mouse" onClick={() => setFollow(!follow)}
        className={cx("relative w-10 h-6 rounded-full transition-colors", follow ? "bg-gold" : "bg-line")}>
        <span className={cx("absolute top-1 w-4 h-4 rounded-full bg-white shadow transition-all", follow ? "left-5" : "left-1")} />
      </button>
    </div>
  );
}
