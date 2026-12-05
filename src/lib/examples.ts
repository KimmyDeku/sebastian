"use client";
import { useEffect, useState } from "react";

/** What Sebastian can do, shown one at a time in the message box. */
export const EXAMPLES = [
  "Book a return flight to Nairobi for next Friday",
  "Find a quiet hotel near Victoria Falls for two nights",
  "Find a chicken curry recipe for four and add the ingredients to my list",
  "Add lunch with Tendai on Thursday at 1pm to my calendar",
  "Compare flights to Dubai in February under $600",
  "Plan a five-day trip to Cape Town with beaches and museums",
  "Find a pharmacy open now near Avondale",
  "Draft a polite reply to my landlord about the leaking roof",
  "Book a table for two at a good restaurant in Borrowdale on Saturday",
  "Remind me to renew my car insurance on 1 March",
];

/**
 * Types each example out, holds it, then erases it and moves to the next (like a person typing).
 * Stops (returns the plain placeholder) while `paused` is true, e.g. once the user starts typing,
 * and respects reduced-motion settings by showing whole examples without the typing effect.
 */
export function useShuffledExample(paused: boolean, fallback = "Ask Sebastian anything…", list = EXAMPLES) {
  const [text, setText] = useState(fallback);
  useEffect(() => {
    if (paused) { setText(fallback); return; }
    const reduced = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    let i = Math.floor(Math.random() * list.length), pos = 0, phase: "type" | "hold" | "erase" = "type", t: any;
    const tick = () => {
      const full = list[i];
      if (reduced) { setText(full); i = (i + 1) % list.length; t = setTimeout(tick, 3500); return; }
      if (phase === "type") { pos++; setText(full.slice(0, pos)); if (pos >= full.length) { phase = "hold"; t = setTimeout(tick, 1900); return; } t = setTimeout(tick, 38); return; }
      if (phase === "hold") { phase = "erase"; t = setTimeout(tick, 20); return; }
      pos -= 2; setText(full.slice(0, Math.max(0, pos)));
      if (pos <= 0) { phase = "type"; pos = 0; i = (i + 1) % list.length; t = setTimeout(tick, 350); return; }
      t = setTimeout(tick, 16);
    };
    t = setTimeout(tick, 600);
    return () => clearTimeout(t);
  }, [paused, fallback, list]);
  return text;
}
