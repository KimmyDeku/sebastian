"use client";
// When a request needs one of the user's apps, Sebastian says so and offers to connect it.
import { api } from "./api";
import { hasGmailToken } from "./gmail";

export type ConnectKind = "gmail" | "calendar";
const MAIL = /\b(e-?mails?|inbox|gmail|my mail|unread|reply to|receipts?|order (mail|updates?)|shipping updates?)\b/i;
const CAL = /\b(google calendar|my calendar|calendar|diary|meeting|appointment)\b/i;

export function needsConnection(text: string): ConnectKind | null {
  if (MAIL.test(text)) return "gmail";
  if (CAL.test(text)) return "calendar";
  return null;
}

let calCache: { at: number; ok: boolean } | null = null;
/** Is it already connected? (Calendar asks the server; Gmail is per device.) */
export async function isConnected(kind: ConnectKind, email: { allowRead?: boolean }): Promise<boolean> {
  if (kind === "gmail") return !!email.allowRead || hasGmailToken("read");
  if (calCache && Date.now() - calCache.at < 60000) return calCache.ok;
  const r = await api<{ connections: any[] }>("/api/calendar/connections", undefined, "GET");
  const ok = !r.ok ? true /* can't tell: don't nag */ : (r.connections || []).some((c) => c.can_write);
  calCache = { at: Date.now(), ok };
  return ok;
}

export const CONNECT_COPY: Record<ConnectKind, (addr: string) => string> = {
  gmail: (a) => `${a}, connect your Gmail and I can read your order mail, find receipts and draft replies for you. I can read but never delete anything, and nothing gets sent without your okay. You can disconnect any time.`,
  calendar: (a) => `${a}, connect Google Calendar and I'll put things there too, so they show up on all your devices. I'll still ask before adding anything, and you can disconnect any time.`,
};

/** Starts connecting. Must run from a click (Google's window is a pop-up or a redirect). */
export async function connect(kind: ConnectKind): Promise<void> {
  if (kind === "gmail") {
    const { grantGmail } = await import("@/components/email/Permission");
    await grantGmail("read");
    return;
  }
  const r = await api<{ url: string }>("/api/calendar/google/connect", { mode: "read_write" });
  if (!r.ok) throw new Error(r.error || "Google Calendar couldn't start connecting.");
  window.location.href = r.url;
}
