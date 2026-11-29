# Calendar Agent: implementation report

Against `CLAUDE.md` (Sebastian Calendar Agent specification), section 24.15.

## Implemented

| Spec | What exists |
|---|---|
| 3 UI | `/calendar`: Daily, Weekly and Monthly views; mini calendar; Today; New event; event count; timezone label; category colours with text labels; category, schedule-type and source filters; Google status; loading, empty, error and offline states; event panel with source, sync state, time, category, description, reminders and history |
| 5 Data model | Migration with connections, connected calendars, unified events (provider references unique), findings, proposals, preferences and audit; row-level security (users read their own rows; only the server writes; tokens unreadable even to their owner) |
| 6.1 OAuth | Server-side authorisation-code flow, least-privilege scopes (read only, or read and add events), signed and expiring state, encrypted tokens (AES-256-GCM), server refresh, revoke on disconnect, reauthorisation state |
| 6.2 Selection | Per calendar: monitor, availability only, add/move events, delete (off by default) |
| 6.3 / 6.4 Sync | Initial import with pagination and recurring instances; incremental sync of changes; cancellations as tombstones; daily full reconciliation; progress saved per calendar |
| 6.5 Two-way | Sebastian events written to the chosen Google calendar and read back to verify; Google updates use the stored etag, so concurrent edits are refused (marked "needs resolving") instead of overwritten |
| 6.6 Deletion | Tombstones; external deletion only when allowed and writable |
| 7 Monitoring | Runs after create, update, delete, sync and on schedule; findings saved with type, severity, events, explanation, suggestions and status; resolved when they no longer apply |
| 8 Conflicts | Direct and buffer-aware overlaps, all-day date semantics, severity from attributes, overloaded days, long meeting runs, protected time, deadline risk, stable keys for deduplication |
| 9 Scheduling | Slot generation within working days and hours, buffers, lunch, deadline, minimum notice; hard constraints reject; soft constraints score with reasons; least-disruptive event chosen |
| 10 Autonomy | Levels 0 to 3 (default: Suggest); approval always required for external attendees, medical, interview, exam, travel, booking, cancel, delete, attendee or location changes, fixed and locked events; limits on automatic moves and notice; rejected proposals not repeated at the same version |
| 11 Notifications | Email for conflicts, proposals, autonomous moves and reminders (contextual); quiet hours; deduplication; delivery status recorded truthfully |
| 12 Safeguards | Server-side policy for every mutation; approvals re-validated (version, time and new conflicts) and expire; event text treated as untrusted (never instructions, shown as plain text, length-limited); honest statuses in every message |
| 13 Tools | `calendar_get_events`, `create`, `update`, `delete`, `find_slots`, `detect_conflicts`, `propose_reschedule`, `execute_reschedule` (approve), `sync_status`, `get_preferences` exist as typed server functions and API routes |
| 14 API | All listed routes except the Google webhook (below), plus history, slots and natural-language parsing |
| 15 Reliability | Optimistic concurrency (version), etags, retries with backoff and jitter (and Retry-After), idempotent upserts, replay-safe jobs |
| 17 Audit | Every operation recorded with previous and new values, reason, decision, approval, provider status and verification |

## Not yet implemented (remaining work)

1. **Google push notifications (webhooks, 6.4):** changes arrive by the 10-minute job instead of instantly.
   Needs `events.watch` channels, renewal and validation.
2. **Editing whole recurring series:** Sebastian works with individual occurrences; series-level edits happen in Google.
3. **Push and in-app delivery for calendar notifications:** email is wired; web push for these needs the
   push subscriptions linked to user accounts.
4. **Agent tools in chat and Tasks:** the typed functions exist; the chat and Tasks planner don't call them yet.
5. **Merging with the older schedule:** the previous Schedule tab, its in-browser clash checker and
   `gsync.ts` still work separately. Next step: import those events into the new calendar and retire the old path.
6. **Travel-time feasibility (7.3), daily and weekly planning (21, 22) on the new data, calendar analytics.**

## Assumptions

- Incremental sync uses Google's "changed since" filter within a window (30 days back, 180 ahead), with a
  daily full reconciliation, instead of sync tokens (which can't be limited to a window with expanded
  recurring events). This meets 6.4's goals; sync tokens can be added later.
- Times are entered in the browser's timezone and stored in UTC with the timezone recorded.
- Google events are imported as **fixed** and **normal** priority; users can change that per event.

## Tests performed

- **30 automated tests** (`npm test`): conflicts (overlap, back-to-back, buffers, cancelled, severity,
  stable keys, overload, protected time, least-disruptive choice), slots (no overlaps, working hours,
  deadlines, weekends, reasons), policy (all four levels, approval rules, guests, read-only calendars,
  deletion, deadlines), validation, encryption and tamper detection, signed state (forged, tampered,
  expired), and Google conversion (timed, all-day, cancelled, availability-only, guests, long text).
- **Migration on PostgreSQL 16**: runs cleanly twice; duplicate provider events refused; invalid times
  refused; a user sees only their own events; token columns unreadable; direct writes refused; the sync's
  insert-or-update works. (Found and fixed a partial-index bug that would have broken syncing.)
- **Browser test of `/calendar`** with simulated server responses: views, colours, conflict markers,
  filters, proposal approval, event panel and history, natural-language quick add. (Found and fixed
  drifting hour labels.)
- **Not tested here:** live Google Calendar and Supabase (no access from the build environment).
  Follow section 8 of the setup guide before calling Google sync operational (spec 24.14).
