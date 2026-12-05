"use client";
import { useEffect } from "react";
import { useStore } from "@/lib/store";
import { cloudEnabled, supabase } from "@/lib/supabase";
import { ensureServerSession } from "@/lib/serverSession";

/**
 * Keeps the server sign-in alive without bothering the user: on opening, and whenever it drops,
 * it's renewed (or a guest session is started) in the background.
 */
export function SignInAgain() {
  useEffect(() => {
    if (!cloudEnabled) return;
    if (useStore.getState().sessionId) ensureServerSession();
    const { data: sub } = supabase.auth.onAuthStateChange((event: string, session: any) => {
      if (event === "SIGNED_OUT" && !session && useStore.getState().sessionId) setTimeout(() => ensureServerSession(true), 300);
    });
    return () => sub?.subscription?.unsubscribe?.();
  }, []);
  return null;
}
