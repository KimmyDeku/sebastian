# Sebastian Concierge: repository-specific plan and status

Based on the Concierge specification (CLAUDE.md) and an inspection of this repository.

## What the repository already had
| Area | Found | Reused? |
|---|---|---|
| Framework | Next.js 14 App Router, TypeScript, Tailwind, Zustand | Yes |
| Auth | Supabase Auth; server checks via `userFromRequest` | Yes, every Concierge route |
| Database | Supabase Postgres with SQL migrations in `supabase/migrations` | Yes, new migration with RLS |
| Booking | AI advice only (`/api/booking`: "cannot see live prices") | No: kept as is; Concierge Booking is a separate, provider-backed flow |
| Flight/hotel suppliers | None | Duffel adapter added; hotels honestly "not connected" |
| Google Places | `/api/places` with `GOOGLE_MAPS_API_KEY` | For Discover (next milestone) |
| Google Calendar OAuth | Server-side, encrypted tokens (`calendar_connections`) | For Scheduling (next milestone); no duplicate connections table |
| Realtime | Not used | Session window polls persisted events (1 s while working, 15 s while waiting) |
| Background work | Vercel functions (60 s), external cron | Bounded steps (one per request, 60 s lease); nothing waits inside a request |
| Paywall | Server-side allowances | Starting a booking search uses one Booking allowance (admins unlimited) |

## Risks and decisions
1. **Vercel Hobby is for personal, non-commercial use.** Sebastian charges $20, so move to Vercel Pro
   (re-check Vercel's current terms).
2. **Payments:** Sebastian must not become merchant of record without a reviewed decision (spec 4.5, 5.12).
   So live bookings stay unavailable: in live mode, Sebastian searches, compares and refreshes prices, but
   doesn't buy. Booking works end to end only in Duffel test mode.
3. **Hotels:** no authorised hotel supplier is configured, so no hotels are shown (spec 5.9).
4. **Browser runtime:** not built (Milestone 6). Every session states that it runs through an API.

## Milestones
| Milestone | Status |
|---|---|
| 1. Audit and foundation | Done (this document) |
| 2. Shared session engine | **Done**: sessions, guarded state machine, events, immutable approvals, artifacts, RLS, pause/resume/stop, polling, session window |
| 3. Booking research MVP | **Done**: form (the 5.3 sample task), Duffel adapter, airport validation with alternatives, normalisation, ranking with reasons, honest hotel state, live refresh on selection, approval snapshot, re-check before ordering with invalidation, idempotent test-mode order, reconciliation after timeouts, verified reference, itinerary |
| 4. Discover MVP | Next |
| 5. Scheduling MVP | After Discover (reuses Calendar Agent OAuth) |
| 6. Browser runtime | Later, separately |
| 7. Production hardening | Later |
