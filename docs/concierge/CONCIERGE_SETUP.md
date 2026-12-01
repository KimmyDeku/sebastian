# Sebastian Concierge: setup

## 1. Database (Supabase → SQL Editor), in order
1. `supabase/migrations/20261202000000_daily_activity.sql` (admin daily users and countries)
2. `supabase/migrations/20261203000000_concierge.sql` (sessions, events, approvals, artifacts, flight offers, orders)
3. `supabase/migrations/20261204000000_concierge_hotels.sql` (hotel results)

## 2. Duffel (flights)
1. Create an account at **duffel.com** and open the dashboard.
2. Under **Developers → Access tokens**, create a **test** token (it starts with `duffel_test_`).
3. Add it to `.env.local` and to Vercel as `DUFFEL_API_TOKEN`, then redeploy.

In test mode Sebastian searches Duffel's **test** inventory (labelled "test mode: not real flights") and
can complete a full booking with Duffel's test balance, so no real money moves.

**Live mode** (a `duffel_live_` token) needs Duffel's commercial onboarding. With a live token, Sebastian
searches real flights and refreshes real prices, but **won't book**: paying for tickets makes someone the
merchant of record, which needs a reviewed payment setup (for example Duffel Payments), plus legal and
compliance review for Zimbabwe, the UAE and other markets. Until then, Sebastian says so plainly.

## 3. Hotels (Stays)
Concierge is the design of the **Booking** section (no separate menu item). Stays work in three tiers:
1. **Duffel Stays** (live availability and total prices): ask Duffel to enable Stays on your account; the
   same `DUFFEL_API_TOKEN` is used. Until it's enabled, Sebastian says "Duffel Stays isn't enabled".
2. Otherwise, **real hotels near the destination** from Google Maps (`GOOGLE_MAPS_API_KEY`; OpenStreetMap
   without it), with **TripAdvisor** ratings (`TRIPADVISOR_API_KEY`). These are marked
   "Availability not checked".
3. Every hotel has **"Check availability on Booking.com"**: Booking.com's own results page, pre-filled with
   the dates, adults, children's ages and rooms. Booking.com has no open search API (its Demand API needs an
   approved partnership) and its terms don't allow scraping, so Sebastian hands off rather than scrapes.

Sebastian never books a hotel itself yet: choosing a stay records the choice and says so.

## 3b. Travel
Each itinerary has **Book your stay and flight**: it fills in the destination, dates and travellers, asks
for the home city, children's ages and rooms, and opens a Booking session with hotels near the itinerary
and flights from the home city.

## 4. Admin: daily active users and countries
`/admin` now shows daily active users (signed-in people, counted once a day) and their countries, from
Vercel's `x-vercel-ip-country` header (no GPS). Vercel's own Analytics counts every visitor, including
people who never sign in, so its numbers are usually higher. To my knowledge Vercel has no public API for
reading Web Analytics; its supported export is **Web Analytics Drains** (Pro plan). Check Vercel's docs.

## 5. What remains (from the specification)
Discover (Google Places and Routes, map, consent), Scheduling (FreeBusy, drafts, Meet, approval), a
browser runtime, email notifications for approvals, and production hardening.
