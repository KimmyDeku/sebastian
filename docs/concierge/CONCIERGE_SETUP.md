# Sebastian Concierge: setup

## 1. Database (Supabase → SQL Editor), in order
1. `supabase/migrations/20261202000000_daily_activity.sql` (admin daily users and countries)
2. `supabase/migrations/20261203000000_concierge.sql` (sessions, events, approvals, artifacts, flight offers, orders)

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

## 3. Hotels
Not connected. A real hotel supplier (with a contract or API access) is needed before Sebastian shows any
hotel or price. Until then the session says "Hotel search isn't connected yet".

## 4. Admin: daily active users and countries
`/admin` now shows daily active users (signed-in people, counted once a day) and their countries, from
Vercel's `x-vercel-ip-country` header (no GPS). Vercel's own Analytics counts every visitor, including
people who never sign in, so its numbers are usually higher. To my knowledge Vercel has no public API for
reading Web Analytics; its supported export is **Web Analytics Drains** (Pro plan). Check Vercel's docs.

## 5. What remains (from the specification)
Discover (Google Places and Routes, map, consent), Scheduling (FreeBusy, drafts, Meet, approval), a
browser runtime, email notifications for approvals, and production hardening.
