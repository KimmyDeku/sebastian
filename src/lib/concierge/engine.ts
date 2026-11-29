// The shared Concierge Session Engine: states, transitions, risk policy, approval fingerprints and
// event sanitisation (CLAUDE.md sections 3, 4 and 9). Pure: no database, network or UI.
import { createHash } from "crypto";

export const STATES = ["created", "understanding", "awaiting_clarification", "checking_permissions", "preparing", "executing", "reviewing", "awaiting_selection", "awaiting_approval", "approved", "completing", "verifying", "completed", "research_completed", "needs_attention", "failed", "cancelled", "expired"] as const;
export type State = (typeof STATES)[number];
export const TERMINAL: State[] = ["completed", "research_completed", "failed", "cancelled", "expired"];
/** States in which Sebastian works on its own (the UI keeps advancing these). */
export const RUNNING: State[] = ["created", "understanding", "checking_permissions", "preparing", "executing", "reviewing", "approved", "completing", "verifying"];

/** Legal transitions, enforced on the server (3.3). Any state may go to cancelled/failed/needs_attention unless terminal. */
const NEXT: Record<State, State[]> = {
  created: ["understanding"],
  understanding: ["awaiting_clarification", "checking_permissions"],
  awaiting_clarification: ["understanding"],
  checking_permissions: ["preparing"],
  preparing: ["executing"],
  executing: ["executing", "reviewing"],
  reviewing: ["awaiting_selection", "research_completed"],
  awaiting_selection: ["awaiting_selection", "awaiting_approval", "research_completed", "expired"],
  awaiting_approval: ["approved", "awaiting_selection", "expired"],
  approved: ["completing", "awaiting_approval", "awaiting_selection"],
  completing: ["completing", "verifying", "awaiting_approval", "awaiting_selection"],
  verifying: ["verifying", "completed"],
  completed: [], research_completed: ["awaiting_selection"], failed: [], cancelled: [], expired: ["awaiting_selection"],
  needs_attention: ["awaiting_selection", "awaiting_approval", "completing", "verifying", "research_completed"],
};
export function canTransition(from: State, to: State) {
  if (from === to && !["executing", "completing", "verifying", "awaiting_selection"].includes(from)) return false;
  if (TERMINAL.includes(from)) return NEXT[from].includes(to);
  if (to === "cancelled" || to === "failed" || to === "needs_attention") return true;
  return NEXT[from].includes(to);
}

/** Risk levels are decided here, never by the language model (4.1). */
export type Risk = "R0" | "R1" | "R2" | "R3" | "human";
const RISK: Record<string, Risk> = {
  search_flights: "R0", search_hotels: "R0", resolve_places: "R0", refresh_offer: "R0", search_places: "R0", compute_routes: "R0", read_freebusy: "R0",
  shortlist: "R1", draft_event: "R1", prepare_itinerary: "R1",
  create_calendar_event: "R2", send_invitations: "R2", hold_booking: "R2",
  create_flight_order: "R3", pay: "R3", cancel_booking: "R3",
  captcha: "human", mfa: "human", login: "human",
};
export const riskOf = (action: string): Risk => RISK[action] ?? "R3"; // unknown actions get the strictest level
export const needsApproval = (r: Risk) => r === "R2" || r === "R3";

/** Canonical JSON (sorted keys), so the same action always has the same fingerprint. */
export function canonical(v: any): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
  if (v && typeof v === "object") return `{${Object.keys(v).sort().filter((k) => v[k] !== undefined).map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(",")}}`;
  return JSON.stringify(v ?? null);
}
export const snapshotHash = (snapshot: any) => createHash("sha256").update(canonical(snapshot)).digest("hex");

/** Removes secrets and masks personal data before anything is written to events or logs (9.2, 10.1). */
const SECRET = /(token|secret|password|authorization|cookie|card|cvc|cvv|pan|otp|passport|api[_-]?key)/i;
export function sanitize(v: any, depth = 0): any {
  if (depth > 6) return "[…]";
  if (Array.isArray(v)) return v.slice(0, 50).map((x) => sanitize(x, depth + 1));
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, SECRET.test(k) ? "[removed]" : /^(born_on|date_of_birth|phone(_number)?|email)$/i.test(k) ? "[masked]" : sanitize(x, depth + 1)]));
  if (typeof v === "string") return v.replace(/\b(?:\d[ -]?){13,19}\b/g, "[card number removed]").slice(0, 500);
  return v;
}
export const newRef = () => `CS-${createHash("sha256").update(`${Date.now()}-${Math.random()}-${process.hrtime?.().join("")}`).digest("base64url").replace(/[^A-Za-z0-9]/g, "").slice(0, 10).toUpperCase()}`;
