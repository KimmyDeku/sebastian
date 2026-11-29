// The permission policy (CLAUDE.md sections 10 and 12). Every calendar action passes through `evaluate`
// on the server. The agent's reasoning is never authorisation.
import type { CalEvent, Prefs } from "./types";
import { ms, MIN } from "./types";
import { isFixed } from "./conflicts";

export type Action = "create" | "update" | "move" | "cancel" | "delete" | "change_attendees" | "change_location";
export type Decision = { allowed: boolean; autonomous: boolean; requiresApproval: boolean; reasons: string[] };

const SENSITIVE = /\b(doctor|dentist|clinic|hospital|medical|therapy|interview|exam|examination|court|flight|check-?in|booking)\b/i;
const hasExternal = (e: CalEvent) => (e.attendees || []).some((a) => !a.self) || e.organizer_self === false;

/**
 * Decides whether an action on an event may run by itself, needs the user's approval, or is not allowed.
 * `actor` is "user" for the user's own direct actions in the app, "agent" for Sebastian acting on its own.
 */
export function evaluate(action: Action, e: CalEvent | null, prefs: Prefs, actor: "user" | "agent", ctx: { now?: number; calendarWritable?: boolean; deleteAllowed?: boolean; newStart?: string } = {}): Decision {
  const reasons: string[] = [];
  const now = ctx.now ?? Date.now();
  // Provider permissions apply to everyone, including the user.
  if (e && e.owner_source === "google") {
    if (ctx.calendarWritable === false && action !== "create") return { allowed: false, autonomous: false, requiresApproval: false, reasons: ["This Google calendar is read-only for Sebastian."] };
    if (e.organizer_self === false && (action === "move" || action === "update")) return { allowed: false, autonomous: false, requiresApproval: false, reasons: ["You're a guest at this event, so only its organiser can change it."] };
    if (action === "delete" && !ctx.deleteAllowed) return { allowed: false, autonomous: false, requiresApproval: false, reasons: ["Deleting events in Google Calendar isn't switched on for this calendar."] };
  }
  if (actor === "user") return { allowed: true, autonomous: true, requiresApproval: false, reasons: ["Your own action."] };
  if (action === "create") return { allowed: true, autonomous: prefs.autonomy_level >= 2, requiresApproval: prefs.autonomy_level < 2, reasons: [prefs.autonomy_level >= 2 ? "Adding events is allowed at your autonomy level." : "Sebastian suggests; you approve."] };
  if (!e) return { allowed: false, autonomous: false, requiresApproval: false, reasons: ["Event not found."] };

  // Always approval-required (10.3)
  const approval: string[] = [];
  if (action === "cancel" || action === "delete") approval.push("Cancelling or deleting always needs your approval.");
  if (action === "change_attendees" || action === "change_location") approval.push("Changing attendees, links or locations needs your approval.");
  if (hasExternal(e)) approval.push("Other people are involved.");
  if (e.user_locked || isFixed(e)) approval.push(e.user_locked ? "You've locked this event." : "This is a fixed event.");
  if (e.event_type === "travel" || SENSITIVE.test(`${e.title} ${e.event_type}`)) approval.push("Medical, interview, exam, travel or booking events always need your approval.");
  if (e.requires_approval) approval.push("You asked to approve changes to this event.");
  if (e.category === "break" || prefs.protected_event_types.includes(e.event_type)) approval.push("This is protected time.");
  if (ctx.newStart && e.deadline_at && ms(ctx.newStart) + (ms(e.end_at) - ms(e.start_at)) > ms(e.deadline_at)) return { allowed: false, autonomous: false, requiresApproval: false, reasons: ["That time is after the deadline."] };

  // Limits (10.4)
  if ((e.auto_moves || 0) >= prefs.max_auto_moves_per_event) approval.push("This event has already been moved automatically the maximum number of times.");
  if (ms(e.start_at) - now < prefs.min_notice_minutes * MIN) approval.push("It starts too soon to move without asking.");

  // Autonomy level (10.1)
  const flexible = e.flexibility === "flexible" || e.flexibility === "highly_flexible";
  if (prefs.autonomy_level === 0) return { allowed: false, autonomous: false, requiresApproval: false, reasons: ["You've set Sebastian to monitor only."] };
  if (prefs.autonomy_level === 1) return { allowed: true, autonomous: false, requiresApproval: true, reasons: ["Sebastian suggests; you approve.", ...approval] };
  if (approval.length) return { allowed: true, autonomous: false, requiresApproval: true, reasons: approval };
  if (prefs.autonomy_level === 2 && flexible) return { allowed: true, autonomous: true, requiresApproval: false, reasons: ["A flexible task, and you've allowed Sebastian to move flexible tasks."] };
  if (prefs.autonomy_level === 3 && (flexible || e.auto_reschedule_allowed)) return { allowed: true, autonomous: true, requiresApproval: false, reasons: ["Allowed by your automation rules."] };
  reasons.push("Not covered by your automation rules.");
  return { allowed: true, autonomous: false, requiresApproval: true, reasons };
}
