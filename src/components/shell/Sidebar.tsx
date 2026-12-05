"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Plus, LogOut, Trash2, ArrowUpRight, PanelLeftClose } from "lucide-react";
import { PLAN_NAMES } from "@/lib/billing";
import { SebastianMark } from "../SebastianMark";
import { PRIMARY, SUITES } from "./nav";
import { useNewRecs } from "@/lib/recommend";
import { useData, useStore, actions } from "@/lib/store";
import { cx, relTime } from "@/lib/util";
import { useState } from "react";
import { ConfirmDialog } from "../ui/Modal";
import { useUI } from "@/lib/ui";

export function useUpcomingCount() {
  const d = useData();
  return d.schedule.filter((e) => new Date(e.end || e.start).getTime() >= Date.now() - 3600000).length;
}

export function SidebarContent({ onNavigate, floating = false }: { onNavigate?: () => void; floating?: boolean }) {
  const path = usePathname();
  const router = useRouter();
  const d = useData();
  const plan = (d.prefs as any)?.plan || "silver";
  const [confirmOut, setConfirmOut] = useState(false);
  const active = (h: string) => (h === "/" ? path === "/" : path.startsWith(h));
  const newRecs = useNewRecs();
  const card = floating ? "glass rounded-2xl" : "";
  const chats = [...d.chats].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 6);

  return (
    <div className="flex flex-col gap-3 h-full min-h-0">
      {/* Logo and new chat */}
      <div className={cx(card, "p-3")}>
        <div className="flex items-center gap-1">
          <Link href="/" onClick={onNavigate} aria-label="Sebastian home" className="flex-1 min-w-0 flex items-center gap-2.5 px-1">
            <SebastianMark size={30} /><span className="font-serif text-[1.35rem] leading-none tracking-tight">Sebastian</span>
          </Link>
          {floating && <button onClick={() => useUI.getState().setSidebar(false)} aria-label="Hide menu" title="Hide menu" className="w-8 h-8 rounded-lg hover:bg-cream inline-flex items-center justify-center text-muted"><PanelLeftClose className="w-4 h-4" strokeWidth={1.6} /></button>}
        </div>
        <button onClick={() => { onNavigate?.(); router.push("/chat?new=1"); }} className="mt-3 h-10 w-full rounded-xl bg-gold text-white inline-flex items-center justify-center gap-2 text-[13.5px] hover:bg-gold-deep shadow-soft">
          <Plus className="w-4 h-4" aria-hidden /> New chat
        </button>
      </div>

      {/* Main menu */}
      <nav aria-label="Main" className={cx(card, "p-2")}>
        {PRIMARY.map((n) => (
          <Link key={n.href + n.label} href={n.href} onClick={onNavigate} aria-current={active(n.href) ? "page" : undefined}
            className={cx("flex items-center gap-3 h-10 [@media(max-height:820px)]:h-9 px-3 rounded-xl text-[13.5px] transition-colors", active(n.href) ? "bg-cream text-ink font-normal" : "text-ink hover:bg-cream/60")}>
            <n.icon className={cx("w-[18px] h-[18px]", active(n.href) ? "text-gold" : "text-ink")} strokeWidth={1.6} aria-hidden />
            <span className="flex-1">{n.label}</span>
            {n.badge === "recs" && newRecs && <span className="w-2 h-2 rounded-full bg-[#22A55B]" aria-label="New suggestions" title="Sebastian found new things for you" />}
          </Link>
        ))}
        <p className="px-3 pt-3 pb-1 text-[11px] uppercase tracking-[.14em] text-muted">Suites</p>
        <div className="grid grid-cols-3 gap-1 px-1 pb-1">
          {SUITES.filter((s) => !["news", "schedule"].includes(s.key)).map((s) => (
            <Link key={s.key} href={s.href} onClick={onNavigate} aria-current={active(s.href) ? "page" : undefined} title={s.label}
              className={cx("flex flex-col items-center justify-center gap-1 h-14 [@media(max-height:820px)]:h-12 rounded-xl text-[11px]", active(s.href) ? "bg-cream" : "hover:bg-cream/60")}>
              <s.icon className="w-4 h-4 text-gold" strokeWidth={1.6} aria-hidden />{(s as any).short || s.label}
            </Link>
          ))}
        </div>
      </nav>

      {/* Recent chats */}
      <div className={cx(card, "p-2 flex-1 min-h-[104px] [@media(max-height:820px)]:min-h-[72px] overflow-y-auto no-scrollbar")}>
        <div className="flex items-center justify-between px-2 pt-1 pb-1"><p className="text-[11px] uppercase tracking-[.14em] text-muted">Recent chats</p><Link href="/history?tab=chats" onClick={onNavigate} className="text-[11.5px] text-muted hover:text-ink underline underline-offset-2">History</Link></div>
        {chats.length === 0 && <p className="px-2 py-2 text-[12.5px] text-muted-soft">Your conversations will appear here.</p>}
        <ul>
          {chats.map((c) => (
            <li key={c.id} className="group relative">
              <Link href={`/chat?id=${c.id}`} onClick={onNavigate} className="block px-2 py-2 pr-8 rounded-xl hover:bg-cream/60" title={c.title}>
                <span className="block truncate text-[13px]">{c.title}</span>
                <span className="block text-[11px] text-muted">{relTime(c.updatedAt)}</span>
              </Link>
              <button onClick={() => actions.deleteChat(c.id)} aria-label={`Delete chat: ${c.title}`} className="absolute right-1 top-1/2 -translate-y-1/2 opacity-0 group-hover:opacity-100 focus:opacity-100 w-7 h-7 rounded-full hover:bg-cream inline-flex items-center justify-center text-muted">
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </li>
          ))}
        </ul>
      </div>

      {/* Log out */}
      <button onClick={() => setConfirmOut(true)} className={cx(card, "flex items-center gap-3 h-11 px-4 rounded-2xl text-[13.5px] hover:bg-cream/60 text-left")}>
        <LogOut className="w-[18px] h-[18px]" strokeWidth={1.6} aria-hidden />Log out
      </button>

      {/* Plan */}
      {plan === "silver" ? (
        <div className="rounded-2xl p-4 [@media(max-height:820px)]:p-3 [@media(max-height:820px)]:flex [@media(max-height:820px)]:items-center [@media(max-height:820px)]:gap-2 text-white shadow-soft shrink-0" style={{ background: "linear-gradient(150deg,#C9944B,#94662A)" }}>
          <p className="font-serif text-[1.2rem] [@media(max-height:820px)]:text-[1.05rem] leading-tight [@media(max-height:820px)]:flex-1">Sebastian Premium</p>
          <p className="text-[12px] text-white/85 mt-1 [@media(max-height:820px)]:hidden">More messages, more live sessions, and every suite unlocked.</p>
          <Link href="/settings#package" onClick={onNavigate} className="mt-3 [@media(max-height:820px)]:mt-0 whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 h-9 px-4 [@media(max-height:820px)]:px-3 rounded-xl bg-ink text-white text-[12.5px] hover:bg-ink-soft">Upgrade now<ArrowUpRight className="w-3.5 h-3.5" aria-hidden /></Link>
        </div>
      ) : (
        <div className={cx(card, "p-3 text-[12.5px] flex items-center gap-2")}><span className="w-2 h-2 rounded-full bg-gold" aria-hidden />{PLAN_NAMES[plan] || plan} member</div>
      )}

      <ConfirmDialog open={confirmOut} title="Log out of Sebastian?" body="Your data stays saved on this device for when you return." confirmLabel="Log out"
        onCancel={() => setConfirmOut(false)} onConfirm={() => { useStore.getState().logout(); router.replace("/login"); }} />
    </div>
  );
}

export function Sidebar() {
  const open = useUI((s) => s.sidebar);
  if (!open) return null;
  return (
    <aside className="hidden lg:flex w-[232px] shrink-0 p-4 pr-0 flex-col min-h-0 overflow-y-auto no-scrollbar">
      <SidebarContent floating />
    </aside>
  );
}
