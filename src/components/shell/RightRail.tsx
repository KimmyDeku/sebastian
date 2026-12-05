"use client";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { AudioLines } from "lucide-react";
import { useAccount } from "@/lib/store";
import { useVoiceAgent } from "../voice/VoiceAgent";
import { Mascot, MascotToggle } from "../Mascot";
import { TopRight } from "./TopBar";

/** Date and time where the user is, and how far through the day they are. */
export function ClockWidget({ className = "" }: { className?: string }) {
  const acc = useAccount();
  const tz = acc?.timezone || undefined;
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => { setNow(new Date()); const t = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(t); }, []);
  if (!now) return <div className={`glass rounded-2xl h-[132px] ${className}`} aria-hidden />;
  const part = (o: Intl.DateTimeFormatOptions) => { try { return now.toLocaleString("en-GB", { timeZone: tz, ...o }); } catch { return now.toLocaleString("en-GB", o); } };
  const time = part({ hour: "2-digit", minute: "2-digit", hour12: false });
  const secs = part({ second: "2-digit" }).padStart(2, "0");
  const date = part({ weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const [h, m] = time.split(":").map(Number);
  const pct = Math.round(((h * 60 + m) / 1440) * 100);
  const place = (tz || Intl.DateTimeFormat().resolvedOptions().timeZone || "").split("/").pop()?.replace(/_/g, " ");
  return (
    <section aria-label="Date and time" className={`glass rounded-2xl px-4 py-3.5 ${className}`}>
      <div className="flex items-baseline gap-1.5">
        <time dateTime={now.toISOString()} className="font-serif text-[2.1rem] leading-none tabular-nums">{time}</time>
        <span className="text-[12px] text-muted tabular-nums" aria-hidden>{secs}</span>
        <span className="ml-auto text-[11.5px] text-muted truncate">{place}</span>
      </div>
      <p className="text-[12.5px] mt-1.5">{date}</p>
      <div className="mt-2.5 flex items-center gap-2" aria-label={`${pct}% of the day has passed`}>
        <span className="flex-1 h-1.5 rounded-full bg-line overflow-hidden"><span className="block h-full bg-gold rounded-full" style={{ width: `${pct}%` }} /></span>
        <span className="text-[11px] text-muted tabular-nums">{pct}% of today</span>
      </div>
    </section>
  );
}

/** Right column on wide screens: account, Sebastian himself, and the clock. */
export function RightRail() {
  const path = usePathname();
  const busy = useVoiceAgent((s) => s.open);
  return (
    <aside className="hidden xl:flex w-[256px] shrink-0 flex-col gap-3 p-4 pl-0 overflow-y-auto no-scrollbar" aria-label="Sebastian and the time">
      <div className="glass rounded-2xl px-2 py-1.5 flex justify-end"><TopRight compact /></div>
      {path !== "/" && <section className="glass rounded-2xl p-4 flex flex-col items-center text-center" aria-label="Sebastian">
        <Mascot size={120} mood={busy ? "happy" : "idle"} label="Sebastian, your butler" />
        <p className="font-serif text-[1.15rem] mt-1">At your service</p>
        <MascotToggle className="mt-2" />
        <button onClick={() => useVoiceAgent.getState().show()} className="mt-3 w-full h-10 rounded-pill bg-ink text-white text-[13px] inline-flex items-center justify-center gap-2 hover:bg-ink-soft">
          <AudioLines className="w-4 h-4" aria-hidden />Talk to Sebastian
        </button>
      </section>}
      <div className="flex-1" />
      <ClockWidget />
    </aside>
  );
}
