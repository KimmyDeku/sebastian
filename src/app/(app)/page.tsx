"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { UtensilsCrossed, Plane, Clock, BarChart3, Mail } from "lucide-react";
import { Composer } from "@/components/Composer";
import { useAccount, useData, actions } from "@/lib/store";
import { greeting } from "@/lib/address";
import { uid } from "@/lib/util";
import { setPendingAttachment } from "@/lib/pending";
import { useEffect, useState } from "react";
import { Mascot, MascotToggle } from "@/components/Mascot";

const CHIPS = [
  { label: "Find a recipe", href: "/recipes", icon: UtensilsCrossed },
  { label: "Plan a trip", href: "/travel", icon: Plane },
  { label: "Plan my week", href: "/schedule", icon: Clock },
  { label: "Review finances", href: "/finance", icon: BarChart3 },
  { label: "Draft & read emails", href: "/email", icon: Mail },
];

export default function Home() {
  const acc = useAccount();
  const d = useData();
  const router = useRouter();
  const [hello, setHello] = useState("");
  useEffect(() => { setHello(greeting(acc, d.prefs)); const t = setInterval(() => setHello(greeting(acc, d.prefs)), 60000); return () => clearInterval(t); }, [acc, d.prefs]);


  const send = (text: string, att: any) => {
    setPendingAttachment(att);
    const id = actions.newChat({ id: uid("m_"), role: "user", content: text, at: new Date().toISOString() });
    router.push(`/chat?id=${id}&pending=1`);
  };

  return (
    <div className="max-w-3xl mx-auto w-full px-5 md:px-8 flex flex-col min-h-[calc(100dvh-11rem)] lg:min-h-[calc(100dvh-4.5rem)]">
      <section className="flex-1 flex flex-col justify-center items-center text-center py-8">
        <Mascot size={150} label="Sebastian, your butler" />
        <MascotToggle className="mt-1 mb-5 text-muted" />
        <h1 className="t-display text-[2rem] sm:text-5xl xl:text-[3.5rem]" suppressHydrationWarning>{hello || "\u00a0"}</h1>
        <p className="mt-3 text-muted text-[15px] md:text-lg font-light">Your intelligent concierge for finding, planning, and discovering.</p>
      </section>

      <section className="sticky bottom-16 lg:bottom-4 pb-2" aria-label="Ask Sebastian">
        <Composer onSend={send} large shuffle>
          <div className="mt-3 flex gap-2 overflow-x-auto no-scrollbar md:flex-wrap md:justify-center -mx-1 px-1 pb-1">
            {CHIPS.map((c) => (
              <Link key={c.label} href={c.href} className="shrink-0 inline-flex items-center gap-2 h-9 px-3.5 rounded-pill bg-paper/70 border border-line/70 text-[13px] hover:bg-cream hover:border-cream-line">
                <c.icon className="w-4 h-4" strokeWidth={1.5} aria-hidden />{c.label}
              </Link>
            ))}
          </div>
        </Composer>
      </section>
    </div>
  );
}
