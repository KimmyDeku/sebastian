# Paywall: implementation report (CLAUDE.md sections 20 to 24)

## Implemented
- **Server-side enforcement (22):** `src/lib/server/paywall.ts` checks the signed-in user on every locked
  route: admin (by verified email, `ADMIN_EMAILS`), premium entitlement, or the free allowance.
- **Atomic usage (21):** a database function uses allowance in one statement; 20 simultaneous requests
  against a limit of 5 allowed exactly 5. Usage is given back when a feature fails.
- **Configurable plans and limits (20, 29):** `billing_plans` and `feature_limits` tables; nothing hardcoded.
- **Entitlements (23):** `entitlements` with expiry; renewing early extends from the current end date.
- **Payments (24):** Paynow and PayPal are verified with the provider on the server, the amount and
  currency are checked against the plan, the payment is recorded once (unique provider reference), and
  only then is Premium granted. Payments are tied to the account that started them.
- **Locked features:** Recipes, Booking, Travel, Discover, Finance and Fashion; chat has a daily limit
  and a per-conversation limit ("start a new chat").
- **Screens (20.4):** paywall window (reason, price, benefits, usage, unlock), plan and usage in Settings,
  the chat banner, and the existing checkout for payment.

## Files
- New: `supabase/migrations/20261125000000_paywall.sql`, `src/lib/server/paywall.ts`,
  `src/app/api/paywall/status/route.ts`, `src/app/api/plans/route.ts`, `src/components/Paywall.tsx`,
  `src/lib/server/__tests__/paywall.test.ts`, `vitest.config.ts`.
- Changed: the recipes, recipes/link, booking, travel (and its parse, inspire, pdf and social routes),
  places, finance, fashion and chat routes; billing start and status; `src/lib/billing.ts`;
  `src/lib/authFetch.ts`; `src/middleware.ts`; the app shell, Settings and Chat pages.

## Not yet implemented
- **Refunds and chargebacks don't remove Premium automatically.** That needs PayPal webhooks (signature
  verified) and Paynow status checks; for now, update the entitlement with the SQL in the setup guide.
- **If someone pays by EcoCash and never reopens Sebastian,** Premium is granted the next time they open
  Settings (the checkout resumes the pending payment). A server-side Paynow callback would make it instant.
- **Recurring subscriptions:** Premium is a 30-day pass that people renew; automatic monthly charging
  would need PayPal Subscriptions.
- **An admin screen** for prices and limits (they're edited with SQL for now).

## Tests
- 9 automated paywall tests (sign-in required; admin never limited, including different capitalisation;
  the "gmai.com" typo is not an admin; free allowance then paywall with usage; premium unlimited; usage
  given back on failure; check-only routes; new-chat limit; switch-off), plus the 30 calendar tests.
- Database tests on PostgreSQL 16: limits, give-back, unlimited, duplicate payments refused, users can't
  call the usage function or grant themselves Premium, and the 20-request race test.
- Browser tests: the paywall window, the checkout opening on the Premium plan, the chat banner, and the
  Settings card for a free user and for the admin. (Found and fixed a bug where a brand-new chat showed
  the "conversation is full" banner.)
- **Not tested here:** live Paynow and PayPal payments. Do the checks in the setup guide, starting with
  PayPal sandbox.
