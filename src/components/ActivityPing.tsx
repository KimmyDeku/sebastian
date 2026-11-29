"use client";
import { useEffect } from "react";
import { useAccount } from "@/lib/store";

/** Tells the server "this user used Sebastian today" at most every 30 minutes (for daily active users). */
export function ActivityPing() {
  const acc = useAccount();
  useEffect(() => {
    if (!acc) return;
    const ping = () => {
      try {
        const last = Number(localStorage.getItem("seb-activity-at") || 0);
        const sameDay = new Date(last).toISOString().slice(0, 10) === new Date().toISOString().slice(0, 10);
        if (sameDay && Date.now() - last < 30 * 60000) return;
        localStorage.setItem("seb-activity-at", String(Date.now()));
      } catch {}
      fetch("/api/activity", { method: "POST" }).catch(() => {});
    };
    ping();
    const onVis = () => document.visibilityState === "visible" && ping();
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [acc?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}
