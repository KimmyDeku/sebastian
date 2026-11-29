import { describe, it, expect } from "vitest";
import { detectConflicts, leastDisruptive, classify } from "../conflicts";
import { findSlots } from "../slots";
import { evaluate } from "../policy";
import { DEFAULT_PREFS, EventInput, EventPatch, type CalEvent, type Prefs } from "../types";

const prefs: Prefs = { ...DEFAULT_PREFS, timezone: "UTC", min_notice_minutes: 0 };
let n = 0;
const ev = (p: Partial<CalEvent>): CalEvent => ({
  id: `e${++n}`, title: "Event", category: "work", event_type: "task", start_at: "2026-12-01T09:00:00Z", end_at: "2026-12-01T10:00:00Z",
  timezone: "UTC", all_day: false, status: "confirmed", priority: "normal", flexibility: "flexible", owner_source: "sebastian", sync_status: "local",
  travel_buffer_before_minutes: 0, travel_buffer_after_minutes: 0, user_locked: false, auto_reschedule_allowed: false, requires_approval: false, version: 1, attendees: [], ...p,
});

describe("conflict detection (CLAUDE.md 8)", () => {
  it("detects a direct overlap", () => {
    const f = detectConflicts([ev({ id: "a" }), ev({ id: "b", start_at: "2026-12-01T09:30:00Z", end_at: "2026-12-01T10:30:00Z" })], prefs);
    expect(f.filter((x) => x.type === "overlap")).toHaveLength(1);
  });
  it("treats back-to-back events as no overlap", () => {
    const f = detectConflicts([ev({}), ev({ start_at: "2026-12-01T10:00:00Z", end_at: "2026-12-01T11:00:00Z" })], prefs);
    expect(f.filter((x) => x.type === "overlap")).toHaveLength(0);
  });
  it("detects buffer-aware conflicts", () => {
    const f = detectConflicts([ev({ travel_buffer_after_minutes: 30 }), ev({ start_at: "2026-12-01T10:15:00Z", end_at: "2026-12-01T11:00:00Z" })], prefs);
    expect(f.map((x) => x.type)).toContain("insufficient_buffer");
  });
  it("ignores cancelled and deleted events", () => {
    const f = detectConflicts([ev({}), ev({ status: "cancelled" }), ev({ deleted_at: "2026-11-01T00:00:00Z" })], prefs);
    expect(f.filter((x) => x.type === "overlap")).toHaveLength(0);
  });
  it("rates two fixed high-priority commitments as critical, and flexible tasks as medium", () => {
    expect(classify(ev({ flexibility: "fixed", priority: "high" }), ev({ flexibility: "fixed", priority: "high" }), true)).toBe("critical");
    expect(classify(ev({}), ev({}), true)).toBe("medium");
  });
  it("gives the same finding the same key (deduplication)", () => {
    const evs = [ev({ id: "x" }), ev({ id: "y", start_at: "2026-12-01T09:30:00Z", end_at: "2026-12-01T10:30:00Z" })];
    expect(detectConflicts(evs, prefs)[0].key).toBe(detectConflicts([...evs].reverse(), prefs)[0].key);
  });
  it("flags overloaded days and protected-time violations", () => {
    const day = Array.from({ length: 9 }, (_, i) => ev({ start_at: `2026-12-02T${String(8 + i).padStart(2, "0")}:00:00Z`, end_at: `2026-12-02T${String(9 + i).padStart(2, "0")}:00:00Z` }));
    expect(detectConflicts(day, prefs).map((f) => f.type)).toContain("overloaded_day");
    const f = detectConflicts([ev({ category: "break", event_type: "break", title: "Lunch" }), ev({ title: "Call" })], prefs);
    expect(f.map((x) => x.type)).toContain("protected_time");
  });
  it("picks the least disruptive movable event, and never a fixed one", () => {
    const meeting = ev({ flexibility: "fixed", event_type: "meeting" }); const task = ev({ flexibility: "highly_flexible" });
    expect(leastDisruptive(meeting, task)?.id).toBe(task.id);
    expect(leastDisruptive(meeting, ev({ flexibility: "fixed" }))).toBeNull();
  });
});

describe("slot finding (CLAUDE.md 9)", () => {
  const busy = [ev({ start_at: "2026-12-01T09:00:00Z", end_at: "2026-12-01T12:00:00Z", flexibility: "fixed" })];
  const req = { durationMinutes: 60, from: "2026-12-01T00:00:00Z", to: "2026-12-02T00:00:00Z", now: "2026-11-30T00:00:00Z" };
  it("never overlaps existing events and stays within working hours", () => {
    const s = findSlots(req, busy, prefs);
    expect(s.length).toBeGreaterThan(0);
    for (const x of s) {
      expect(Date.parse(x.start) >= Date.parse("2026-12-01T12:00:00Z") || Date.parse(x.end) <= Date.parse("2026-12-01T09:00:00Z")).toBe(true);
      expect(new Date(x.start).getUTCHours()).toBeGreaterThanOrEqual(8);
      expect(new Date(x.end).getUTCHours() * 60 + new Date(x.end).getUTCMinutes()).toBeLessThanOrEqual(17 * 60);
    }
  });
  it("respects a hard deadline", () => {
    for (const x of findSlots({ ...req, deadline: "2026-12-01T15:00:00Z" }, busy, prefs)) expect(Date.parse(x.end)).toBeLessThanOrEqual(Date.parse("2026-12-01T15:00:00Z"));
  });
  it("skips weekends unless asked", () => {
    const sat = findSlots({ durationMinutes: 30, from: "2026-12-05T00:00:00Z", to: "2026-12-06T23:00:00Z", now: "2026-11-30T00:00:00Z" }, [], prefs);
    expect(sat).toHaveLength(0);
  });
  it("explains each score", () => {
    expect(findSlots(req, busy, prefs)[0].reasons).toContain("No conflicts");
  });
});

describe("policy (CLAUDE.md 10 and 12)", () => {
  const future = { now: Date.parse("2026-11-01T00:00:00Z") };
  it("monitor-only never moves anything", () => {
    expect(evaluate("move", ev({}), { ...prefs, autonomy_level: 0 }, "agent", future).allowed).toBe(false);
  });
  it("suggest level always asks", () => {
    const d = evaluate("move", ev({}), { ...prefs, autonomy_level: 1 }, "agent", future);
    expect(d.requiresApproval && !d.autonomous).toBe(true);
  });
  it("level 2 moves flexible tasks by itself, but never fixed or external meetings", () => {
    const p2 = { ...prefs, autonomy_level: 2 as const };
    expect(evaluate("move", ev({ flexibility: "flexible" }), p2, "agent", future).autonomous).toBe(true);
    expect(evaluate("move", ev({ flexibility: "fixed" }), p2, "agent", future).autonomous).toBe(false);
    expect(evaluate("move", ev({ attendees: [{ email: "client@x.com" }] }), p2, "agent", future).requiresApproval).toBe(true);
    expect(evaluate("move", ev({ title: "Dentist check-up" }), p2, "agent", future).requiresApproval).toBe(true);
  });
  it("cancelling always needs approval", () => {
    expect(evaluate("cancel", ev({}), { ...prefs, autonomy_level: 3 }, "agent", future).requiresApproval).toBe(true);
  });
  it("refuses guest events and read-only calendars, even for the user", () => {
    expect(evaluate("move", ev({ owner_source: "google", organizer_self: false }), prefs, "user", future).allowed).toBe(false);
    expect(evaluate("update", ev({ owner_source: "google" }), prefs, "user", { ...future, calendarWritable: false }).allowed).toBe(false);
    expect(evaluate("delete", ev({ owner_source: "google", organizer_self: true }), prefs, "user", future).allowed).toBe(false);
  });
  it("won't move past a deadline", () => {
    expect(evaluate("move", ev({ deadline_at: "2026-12-01T11:00:00Z" }), { ...prefs, autonomy_level: 2 }, "agent", { ...future, newStart: "2026-12-01T10:30:00Z" }).allowed).toBe(false);
  });
});

describe("validation", () => {
  it("rejects an end before the start", () => {
    expect(EventInput.safeParse({ title: "x", start_at: "2026-12-01T10:00:00Z", end_at: "2026-12-01T09:00:00Z" }).success).toBe(false);
  });
  it("edits don't invent default values for fields that weren't sent", () => {
    const r = EventPatch.parse({ expected_version: 3, title: "New" });
    expect(r).toEqual({ expected_version: 3, title: "New" });
  });
});
