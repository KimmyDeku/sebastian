"use client";
import { useStore } from "./store";

export type Unfinished = { id: string; title: string; url?: string; note?: string; source: "browser" | "tab"; at: string; status: "open" | "done"; snoozeUntil?: string };
export type Companion = { allowed: boolean | null; lastSeen?: string; version?: string; items: Unfinished[]; openTabs: { title: string; url: string }[]; openTabsAt?: string };
const EMPTY: Companion = { allowed: null, items: [], openTabs: [] };

export function useCompanion(): Companion {
  return useStore((s) => ((s.sessionId ? (s.data[s.sessionId] as any)?.companion : null) as Companion) || EMPTY);
}
export const patchCompanion = (fn: (c: Companion) => Companion) => useStore.getState().patch((d: any) => ({ ...d, companion: fn({ ...EMPTY, ...(d.companion || {}) }) }));
export const openUnfinished = (c: Companion) => c.items.filter((i) => i.status === "open" && (!i.snoozeUntil || new Date(i.snoozeUntil).getTime() <= Date.now()));

/** Whether Sebastian Companion is connected and seen recently in this browser. */
export function companionReady() {
  const s = useStore.getState(); const c: any = s.sessionId ? (s.data[s.sessionId] as any)?.companion : null;
  return !!(c?.allowed && c.lastSeen && Date.now() - new Date(c.lastSeen).getTime() < 7 * 86400e3 && (window as any).__sebastianCompanionHere);
}
/** Sends a request to the extension (it opens the website and shows Sebastian's bow tie there). */
export const sendToCompanion = (msg: any) => window.postMessage({ source: "sebastian-app", ...msg }, window.location.origin);
