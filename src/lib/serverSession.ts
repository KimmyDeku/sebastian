"use client";
// Keeps a live server sign-in behind the scenes, so Sebastian never stops to say "please sign in".
// 1) use the current sign-in; 2) renew it; 3) if it can't be renewed, start a private guest session
// (Supabase anonymous sign-in) so chats, sessions and limits still work on this device.
import { cloudEnabled, supabase } from "./supabase";
import { useStore } from "./store";

let inflight: Promise<string | null> | null = null;
let guestBlockedUntil = 0;

export function ensureServerSession(force = false): Promise<string | null> {
  if (!cloudEnabled) return Promise.resolve(null);
  if (inflight) return inflight;
  inflight = (async () => {
    try {
      if (!force) { const { data } = await supabase.auth.getSession(); if (data?.session?.access_token) return data.session.access_token; }
      const r = await supabase.auth.refreshSession().catch(() => null);
      if (r?.data?.session?.access_token) return r.data.session.access_token;
      // Only for someone using Sebastian on this device (never on the sign-in or welcome pages).
      if (!useStore.getState().sessionId || Date.now() < guestBlockedUntil) return null;
      const g = await supabase.auth.signInAnonymously?.().catch((e: any) => ({ error: e }));
      if (g?.data?.session?.access_token) return g.data.session.access_token;
      guestBlockedUntil = Date.now() + 10 * 60000; // guest sessions are switched off in Supabase: don't retry every request
      return null;
    } finally { setTimeout(() => { inflight = null; }, 0); }
  })();
  return inflight;
}
