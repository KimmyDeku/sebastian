// Shared calendar types and validation (CLAUDE.md section 5). Pure: no database, network or UI.
import { z } from "zod";

export const CATEGORIES = ["work", "personal", "break", "event", "other"] as const;
export const PRIORITIES = ["low", "normal", "high", "critical"] as const;
export const FLEX = ["fixed", "flexible", "highly_flexible"] as const;
export type Category = (typeof CATEGORIES)[number];
export type Priority = (typeof PRIORITIES)[number];
export type Flexibility = (typeof FLEX)[number];

export type CalEvent = {
  id: string; title: string; description?: string | null; category: Category; event_type: string;
  start_at: string; end_at: string; timezone: string; all_day: boolean;
  status: "confirmed" | "tentative" | "cancelled"; priority: Priority; flexibility: Flexibility;
  location?: string | null; meeting_url?: string | null; attendees?: { email?: string; name?: string; self?: boolean; responseStatus?: string }[];
  owner_source: "sebastian" | "google" | "other"; provider_event_id?: string | null; provider_calendar_id?: string | null; provider_etag?: string | null;
  organizer_self?: boolean | null; sync_status: "local" | "pending" | "synced" | "conflict" | "failed";
  travel_buffer_before_minutes: number; travel_buffer_after_minutes: number; deadline_at?: string | null;
  user_locked: boolean; auto_reschedule_allowed: boolean; requires_approval: boolean; auto_moves?: number; version: number;
  availability_only?: boolean; deleted_at?: string | null;
};

export type Prefs = {
  timezone: string; working_days: number[]; work_start: string; work_end: string; lunch_start?: string | null; lunch_end?: string | null;
  min_break_minutes: number; default_duration_minutes: number; default_buffer_minutes: number; max_consecutive_meeting_minutes: number;
  overload_minutes_per_day: number; autonomy_level: 0 | 1 | 2 | 3; max_auto_moves_per_event: number; min_notice_minutes: number;
  protected_event_types: string[]; quiet_start?: string | null; quiet_end?: string | null; reminder_defaults: number[];
};
export const DEFAULT_PREFS: Prefs = {
  timezone: "Africa/Harare", working_days: [1, 2, 3, 4, 5], work_start: "08:00", work_end: "17:00", lunch_start: "12:30", lunch_end: "13:30",
  min_break_minutes: 10, default_duration_minutes: 60, default_buffer_minutes: 0, max_consecutive_meeting_minutes: 180, overload_minutes_per_day: 480,
  autonomy_level: 1, max_auto_moves_per_event: 2, min_notice_minutes: 120, protected_event_types: ["break", "focus_block"], quiet_start: "21:00", quiet_end: "07:00", reminder_defaults: [30],
};

const iso = z.string().refine((s) => !isNaN(Date.parse(s)), "must be a date-time");
const hhmm = z.string().regex(/^\d{2}:\d{2}$/);
/** Input for creating an event (from the UI or the agent). */
const EventBase = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().max(4000).optional().nullable(),
  category: z.enum(CATEGORIES).default("other"),
  event_type: z.string().max(40).default("appointment"),
  start_at: iso, end_at: iso, timezone: z.string().max(60).default("UTC"), all_day: z.boolean().default(false),
  priority: z.enum(PRIORITIES).default("normal"), flexibility: z.enum(FLEX).default("fixed"),
  location: z.string().max(300).optional().nullable(), meeting_url: z.string().url().max(500).optional().nullable(),
  reminder_rules: z.array(z.number().int().min(0).max(40320)).max(5).optional(),
  travel_buffer_before_minutes: z.number().int().min(0).max(480).default(0), travel_buffer_after_minutes: z.number().int().min(0).max(480).default(0),
  deadline_at: iso.optional().nullable(), user_locked: z.boolean().default(false), auto_reschedule_allowed: z.boolean().default(false),
  write_to_google: z.boolean().default(false),
});
const endAfterStart = (e: { start_at?: string; end_at?: string }) => !e.start_at || !e.end_at || Date.parse(e.end_at) >= Date.parse(e.start_at);
export const EventInput = EventBase.refine(endAfterStart, { message: "The end must be after the start", path: ["end_at"] });
/** An edit: any fields, plus the version the editor saw (stale edits are rejected, CLAUDE.md 13). */
export const EventPatch = EventBase.partial().omit({ write_to_google: true })
  .extend({ expected_version: z.number().int().min(1), reason: z.string().max(300).optional() })
  .refine(endAfterStart, { message: "The end must be after the start", path: ["end_at"] });
export const PrefsInput = z.object({
  timezone: z.string().max(60), working_days: z.array(z.number().int().min(0).max(6)).max(7), work_start: hhmm, work_end: hhmm,
  lunch_start: hhmm.nullable(), lunch_end: hhmm.nullable(), min_break_minutes: z.number().int().min(0).max(120), default_duration_minutes: z.number().int().min(5).max(480),
  default_buffer_minutes: z.number().int().min(0).max(240), max_consecutive_meeting_minutes: z.number().int().min(30).max(720), overload_minutes_per_day: z.number().int().min(60).max(1440),
  autonomy_level: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]), max_auto_moves_per_event: z.number().int().min(0).max(10), min_notice_minutes: z.number().int().min(0).max(10080),
  protected_event_types: z.array(z.string().max(40)).max(20), quiet_start: hhmm.nullable(), quiet_end: hhmm.nullable(), reminder_defaults: z.array(z.number().int().min(0).max(40320)).max(5),
}).partial();

export const ms = (iso: string) => Date.parse(iso);
export const MIN = 60000;
