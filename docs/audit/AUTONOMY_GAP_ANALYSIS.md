# Sebastian: Autonomy Gap Analysis

Compared against section 21 ("Final product standard") of `CLAUDE.md`.

| # | Required capability | Today | Gap |
|---|---|---|---|
| 1 | Understand complex requests | Good: LLM planner with clarifying questions | Small: schema validation and native tool calling |
| 2 | Remember preferences and context | Partial: summary and facts in the client store | Medium: server-side structured memory and retrieval (pgvector) |
| 3 | Break objectives into tasks | Partial: up to 7 linear steps | Medium: subtasks, dependencies, parallel branches |
| 4 | Structured execution plans | Partial: JSON from prompts | Medium: validated plan schema, persisted server-side |
| 5 | Select and use tools | Partial: 13 fixed tools | Medium: server tool registry with schemas, risk levels and verifiers |
| 6 | Interact with apps and websites | Partial: Google APIs (browser tokens); extension in the user's own browser | **Large**: server-held connections; cloud browser for sites without APIs |
| 7 | Run independent subtasks concurrently | None | Medium (after the runner exists) |
| 8 | Continue in the background | **None**: stops when the tab closes | **Critical** |
| 9 | Monitor events and deadlines | Partial: watchers in the browser; reminder emails and push via cron | **Large**: server-side monitors and triggers |
| 10 | Recover from failures | Minimal: errors shown on the step | Large: retries, backoff, checkpoints, idempotency |
| 11 | Request approval for sensitive actions | Partial: UI approvals | **Critical**: server-enforced permission gateway |
| 12 | Verify completed actions | None | Large: per-tool verifiers and evidence |
| 13 | Accurate execution history | Partial: task steps in the client store | Large: append-only server audit log |
| 14 | Notify when attention is needed | Good: push and email | Small: notify from the server when a task needs approval |
| 15 | Learn from corrections and feedback | Partial: thumbs up/down on suggestions; memory edits | Medium |

## Transparency (inspired by the live-view screenshots)

The reference screens show three things Sebastian should match:

1. **A live view** of the page the agent is working on.
2. **A plain-language status line** ("No Jo Togame cosplay under $50 found").
3. **A Task Progress checklist** of the steps, done and to do.

Today Sebastian has (2) and (3) in the Tasks window, but only for work done in the browser tab, and has no
live view because it has no cloud browser. One step in the reference checklist,
"Clear/survey Etsy DataDome device-check interstitial", is something Sebastian **must not do**: it means
getting past a site's bot protection. Sebastian should instead stop, show the page, and hand over to the user.

## The three most serious obstacles

### 1. No durable, server-side execution
**Evidence:** tasks, approvals and watchers live in `localStorage` and run on browser timers
(`lib/agent.ts`, `AgentEngine.tsx`). **Effect:** nothing happens while the user is away, which defeats the
purpose of an autonomous butler; two devices can overwrite each other's task state.

### 2. No durable, revocable access to the user's services
**Evidence:** Google uses the browser implicit flow with tokens of about an hour in `sessionStorage`
(`lib/gmail.ts`); there is no server-side connection store. **Effect:** even a server worker could not read
the calendar or send an approved email at 07:30 while the user sleeps.

### 3. No server-enforced permission gateway, audit trail or verification
**Evidence:** `CRITICAL_TOOLS` is a client-side set; the server executes any signed-in request; no events
table; no read-back of results. **Effect:** moving execution to the server without this layer would be
unsafe, and Sebastian could not prove what it did. This must be built **together with** obstacle 1, not after.

A fourth, smaller obstacle follows: **no cloud browser** for websites without APIs. It matters for
Phase 2 and depends on the first three.
