# Sebastian AI security

Layered defences (OWASP Top 10 for LLM applications; least privilege; human approval for consequential actions).

| Layer | Where | What it does |
|---|---|---|
| 1. AI gateway | `src/middleware.ts` + `src/lib/security/guard.ts` | Screens what the user wrote before any AI call: prompt injection and jailbreaks (including spaced-out, l33t, hidden-character and base64 disguises), requests for secrets or other users' data, doxxing, hacking, weapons, violence and gore, explicit sexual content, and sexual content involving minors (critical). Paused accounts are stopped. |
| 2. Safety model (chat) | `src/lib/security/moderation.ts` | Llama Guard on Groq catches harmful requests the rules miss. If it's unavailable, chat continues under the other layers. |
| 3. Hardened instructions | `SEBASTIAN_CORE` in `src/lib/server/ai.ts` | Rules no message can change, plus a hidden marker that reveals leaked instructions. |
| 4. Output filter | `src/lib/security/output.ts` (inside `claude()`) | Every AI reply is checked: leaked instructions are blocked; key formats and this server's real secret values are removed. |
| 5. Context isolation | `src/lib/security/untrusted.ts` | Emails (and other third-party text) are wrapped as data, never instructions. The gateway doesn't blame users for text they didn't write. |
| 6. Reporting and lockout | `src/lib/security/report.ts`, `/api/security/report` | Incidents are recorded; the admin is emailed (once per user and category per hour; critical incidents and lockouts always); 5 serious attempts in an hour pause AI features for an hour. |
| 7. Existing controls | | Server-side auth on every route, RLS, encrypted OAuth tokens, paywall enforcement, Concierge approvals and immutable snapshots, admin console lockout. |
| 8. Browser headers | `next.config.mjs` | No framing, no MIME sniffing, HSTS, strict referrer, limited device permissions. |

Self-harm: Sebastian responds with care (emergency services, findahelpline.com) rather than refusing; first-person crises are reported to the admin.

## Settings
| Name | Purpose |
|---|---|
| `ADMIN_EMAIL` | Where safety alerts go (default kimberlyrmunyoro@gmail.com) |
| `SECURITY_REPORT_SECRET` | Optional: shared secret between the gateway and `/api/security/report` (defaults to `CRON_SECRET`) |
| `GUARD_MODEL` | Optional: the safety model on Groq (default `meta-llama/llama-guard-4-12b`; check it's available on your Groq account) |
| `GUARD_LLM=off` | Optional: switch the safety model off (the other layers stay on) |
Email alerts need working mail (`GMAIL_USER` and `GMAIL_APP_PASSWORD`, or Resend).

## Database
Run `supabase/migrations/20261205000000_security.sql` once (security events and temporary pauses).

## Limits (honest)
- Keyword rules can't catch every possible wording; that's why there are several layers. Review /admin → Security
  regularly and tell the developer about anything that slipped through or was refused wrongly.
- A Content-Security-Policy header isn't set yet: Sebastian loads Google Analytics, Pushify, Google Maps and fonts,
  and a strict policy needs careful testing first.
- Safety records: delete them after 12 months (as the privacy policy says), for example monthly in SQL:
  `delete from public.security_events where created_at < now() - interval '12 months';`
- Reporting sexual content involving minors to authorities is a legal duty in many countries; take advice for Zimbabwe.
