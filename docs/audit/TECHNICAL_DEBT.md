# Sebastian: Technical Debt

Severity: **Critical** (blocks autonomy or risks user harm), **High**, **Medium**, **Low**.

| # | Issue | Evidence | Severity | Proposed solution | Depends on |
|---|---|---|---|---|---|
| 1 | Task execution runs in the browser | `lib/agent.ts` (`run`, `execute`), `components/agent/AgentEngine.tsx` timers | Critical | Server-side task store and worker (see roadmap Phase 1) | #3, durable runner choice |
| 2 | Google access is browser-only and expires in about an hour | `lib/gmail.ts` uses `initTokenClient` (implicit flow) and `sessionStorage` | Critical | Server-side OAuth authorisation-code flow with encrypted refresh tokens, or a connection platform (Composio) | Encryption key; Google app verification for restricted Gmail scopes |
| 3 | Whole user state is one JSON document, last write wins | `lib/supabase.ts` `pushCloud`/`pullCloud` on `sebastian_users.data` | High | Normalised tables for tasks, steps, events, approvals and connections; keep the JSON document for UI preferences during migration | Migration plan |
| 4 | Approvals and risk enforced only in the UI | `CRITICAL_TOOLS` in `lib/agent.ts`; server routes accept any signed-in request | Critical | Server Permission Gateway: every action goes through one server function that checks permission, risk and approval | #1 |
| 5 | No audit log or execution evidence | No events table; task history lives in the client store | High | Append-only `task_events` table; evidence fields (provider IDs, read-back results, screenshots) | #3 |
| 6 | No verification of external actions | Calendar add returns an ID but nothing is read back; email send not confirmed in Sent | High | Each tool defines a verifier (for example, read the event back) | #4 |
| 7 | AI output is parsed from free text | `extractJSON` in `lib/server/ai.ts`; no schema validation | High | Zod schemas for every structured response and tool input; reject and retry on invalid output | None |
| 8 | No native tool calling | Planner prompt lists tools in prose | Medium | Use Groq's OpenAI-compatible `tools` parameter (or a stronger model for planning) with Zod-derived schemas | #7 |
| 9 | No automated tests or CI | No test files in the repository | High | Vitest for logic, Playwright for key flows, GitHub Actions on every push | None |
| 10 | No error monitoring | `console` only | Medium | Sentry (errors) and structured logs; OpenTelemetry later | Sentry account |
| 11 | Background work depends on an external cron service | cron-job.org calling `/api/push/run` | Medium | Replace with the durable runner's schedules (or Vercel Cron) | Runner choice |
| 12 | Untrusted content reaches the AI without isolation | `/api/browse` sends page text; email triage sends message bodies | High | Wrap external content as clearly delimited data, strip instructions, never let it trigger tools directly; prompt-injection tests | #4 |
| 13 | Two separate task systems | `lib/agentTasks.ts` + `voice/runTask.ts` vs `lib/agent.ts` | Medium | Voice becomes another way to create and approve the same server tasks | #1 |
| 14 | `sebastian_users` table definition isn't in the repository | Only push, notify and waitlist SQL files exist | Medium | Add versioned migrations (`supabase/migrations`) for every table, with row-level security | None |
| 15 | Legacy local accounts with client-side password hashing | `Account.passwordHash` and `salt`; used when Supabase isn't configured | Medium | Require Supabase accounts in production; remove local accounts | Migration for any remaining local users |
| 16 | Extension holds a Supabase access token | `browser-extension/background.js` stores `token` in `chrome.storage.local` | Medium | Short-lived, narrowly scoped extension tokens issued by the server | Server token endpoint |
| 17 | AI helper is misnamed | `claude()` in `lib/server/ai.ts` calls Groq | Low | Rename to `llm()` with a provider setting | None |
| 18 | In-memory caches in serverless functions | `lib/server/photos.ts` maps | Low | Fine for now; move to a shared cache only if costs rise | None |
| 19 | Window globals as cross-component state | `__sebastianLastRecipe`, `__sebastianCompanionHere` | Low | Move into the store | None |
| 20 | Rate limiting is ad hoc | Only contact, waitlist and notify routes limit requests | Medium | Shared per-user rate limiter (for example Upstash) on AI and action routes | None |
