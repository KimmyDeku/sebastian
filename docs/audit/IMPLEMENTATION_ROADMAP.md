# Sebastian: Implementation Roadmap

Principle: the **smallest changes that remove the three critical obstacles** (see AUTONOMY_GAP_ANALYSIS.md),
built so that each step works and is tested before the next. Existing features keep working throughout.

## Key decisions (proposed)

| Question | Proposal | Why |
|---|---|---|
| Source of truth for tasks | **Postgres (Supabase) tables** | One owner of task state; the runner and the UI read and write it; queryable; auditable |
| Durable execution | **Trigger.dev** (one platform only) | TypeScript, deploys alongside Next.js on Vercel, built-in retries, schedules and "wait for a token" pauses that suit human approval, and live run status. Temporal is more powerful but needs its own cluster or paid cloud and more engineering; not justified yet |
| Agent orchestration | **Keep the current planner for Phase 1; evaluate LangGraph in Phase 3** | Today's plans are short and linear. LangGraph pays off with branching, specialists and checkpointed reasoning; adopting it now adds a second owner of state |
| Structured AI output | **Zod schemas + native tool calling** | Removes free-text parsing; invalid output is rejected and retried |
| Google access | **Server-side OAuth (authorisation code + encrypted refresh tokens)**, Calendar first | Calendar's scope is "sensitive", not "restricted", so verification is lighter than Gmail's. Composio to be evaluated before Gmail |
| Cloud browser (Phase 2) | **Browserbase + Playwright, with Stagehand where selectors fail** | Isolated sessions and a **live view** that matches the transparency screenshots |
| Monitoring | **Sentry** in Phase 1 | Errors in background work are invisible otherwise |

## Phase 1: Autonomous execution foundation (critical)

Estimated effort: **3 to 5 weeks** for one full-stack engineer.

| Step | What | Effort | Depends on |
|---|---|---|---|
| 1.1 | **Migrations** in `supabase/migrations`: `tasks`, `task_steps`, `task_events` (append-only), `approvals`, `connections` (encrypted tokens), plus the existing `sebastian_users` definition. Row-level security: users read their own rows; only the server writes | 2 days | none |
| 1.2 | **Task service** (`lib/server/tasks`): create a task from a request, plan it (existing planner, now validated), and move it through the lifecycle states in CLAUDE.md section 5; every change writes a `task_events` row | 4 days | 1.1 |
| 1.3 | **Tool registry** (`lib/server/tools`): each tool declares an input schema, risk level (low, medium, high), the connection it needs, `execute()` and `verify()`. Port today's 13 tools; hand-off tools (open link, fill form, shop) stay hand-offs | 4 days | 1.2 |
| 1.4 | **Permission Gateway**: one server function every action passes through: who, which tool, which connection, what risk, approved or not. High-risk actions always need explicit approval; approvals expire after 24 hours | 3 days | 1.3 |
| 1.5 | **Runner** (Trigger.dev): `run-task` executes steps, pauses on approvals until the user responds, retries transient errors with backoff, uses idempotency keys so a retried step can't double-act, and records evidence | 5 days | 1.2 to 1.4, Trigger.dev account |
| 1.6 | **Google Calendar connection** on the server: connect, refresh, revoke; the first tools (`add_event`, `reschedule_event`, read for clashes) use it and **read the event back** to verify | 4 days | 1.1, Google Cloud redirect URI |
| 1.7 | **Tasks UI on server data** (live updates via Supabase Realtime): the live-view design below, plus pause, resume, cancel, approve and reject from the app, push or email | 4 days | 1.2, 1.5 |
| 1.8 | **Tests and monitoring**: Vitest for the state machine and gateway; a Playwright test that creates a task, closes the browser and checks it completes; failure-injection tests; Sentry | 3 days | all |

**Acceptance (from CLAUDE.md):** a task continues after the user closes the browser, and recovers after a
temporary execution failure. Additionally: an approval-required step can't run without approval
(tested), and every external action has a verified result or a clear failure.

The browser task engine stays as a fallback until 1.7 is live, then the voice concierge and Tasks both
create server tasks (removing the duplicate system).

## Task live view (from the reference screenshots)

```text
+---------------------------------------------------------+
|  [ live view: the page Sebastian is working on ]        |   Phase 2 (cloud browser); in Phase 1, a
|                                                         |   result card or link for API steps
+---------------------------------------------------------+
   ( ✓  Found 3 jackets under $50 )   [ Task progress ]       plain-language status pill + button
+---------------------------------------------------------+
| Task progress                                       ×   |
| ✓ Search Etsy for Wind Breaker costumes                 |   done
| ● Filter to under $50, best rated                       |   in progress
| ○ Pick the 3 best full costumes (no keychains or wigs)  |   to do
| ⏸ Etsy asked to check you're human: your turn           |   hand-over, never bypassed
+---------------------------------------------------------+
```

Rules: progress reflects real step states (no invented percentages); each completed external action shows
its evidence (event link, sent message, screenshot); when a site shows a CAPTCHA, login or device check,
Sebastian **stops and hands over**.

## Phase 2: Tools and browser autonomy (critical)

Browserbase sessions per task with live view; Playwright actions with confirmation evidence; hand-over on
CAPTCHAs and logins; MCP client and a tool registry exposed as MCP; Composio evaluation for Gmail, Drive and
Slack; Gmail on the server after Google's verification. **Acceptance:** one meaningful multi-step workflow
using external tools, with verified results. Estimated effort: 4 to 6 weeks.

## Phase 3: Memory and specialists (high)

Structured memory tables + pgvector retrieval; specialist agents (Scheduling, Communication, Travel,
Research, Lifestyle, Finance) each with restricted tools; task dependencies and parallel subtasks; LangGraph
evaluation. Estimated effort: 4 to 6 weeks.

## Phase 4: Proactive intelligence (high)

Move today's browser watchers (clashes, briefing, subscriptions, routines, suggestions) to per-user
Trigger.dev schedules; user-defined monitoring rules; webhooks where providers offer them. Retire the
external cron. Estimated effort: 3 to 4 weeks.

## Phase 5: Reliability (high)

Benchmark of supported tasks and the Sebastian Autonomy Index (CLAUDE.md section 18); prompt-injection and
permission tests; cost per task; failure drills. Ongoing.

## Decisions and accounts needed from Kimberly

1. **Trigger.dev:** create a free account and project; add `TRIGGER_SECRET_KEY` (and project ID) to Vercel.
2. **Encryption key** for stored connections: `CONNECTIONS_ENCRYPTION_KEY` (32 random bytes, kept only in Vercel).
3. **Google Cloud:** add the server redirect URI (`https://sebastianai.co.zw/api/connections/google/callback`)
   and plan Google's app verification (Calendar first; Gmail's restricted scopes need a security assessment
   for more than 100 users).
4. **Sentry:** free account; `SENTRY_DSN`.
5. **Later (Phase 2):** Browserbase account and budget; decision on Composio.

## Risks

| Risk | Mitigation |
|---|---|
| Google verification takes weeks | Start with Calendar; keep the browser flow for Gmail meanwhile; evaluate Composio |
| Planning quality of the current model | Validate with schemas; measure on a task benchmark; route planning to a stronger model if needed |
| Migration from the single JSON document | Move one domain at a time (tasks first); keep the JSON document for UI preferences |
| Cost of background AI and browsers | Per-task cost tracking from Phase 1; limits per user |
| Prompt injection from emails and web pages | External content treated as data; tools only callable through the gateway; dedicated tests |
