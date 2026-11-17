# Sebastian: Architecture Audit

Date: November 2026. Based on inspection of the repository (about 16,300 lines of TypeScript, 22 pages,
44 API route handlers). No functional changes were made during this audit.

## 1. Summary

Sebastian is a **Next.js 14 web application whose intelligence and task execution live mostly in the
user's browser**. The server is a collection of stateless request handlers: most call an AI model or a
third-party API and return a result. Durable server-side state is limited to push notifications, email
notifications, the waitlist and billing.

That design made Sebastian quick to build and cheap to run, but it is the main reason Sebastian cannot yet
work autonomously: **when the browser tab closes, Sebastian stops**.

## 2. Technology stack (as found)

| Layer | What is used | Notes |
|---|---|---|
| Framework | Next.js 14.2.18 (App Router), React 18, TypeScript | One app: pages and API routes together |
| Styling | Tailwind CSS | Cream, black and gold design system |
| Client state | Zustand with `persist` to `localStorage` (`sebastian-store-v1`) | **All user data** (chats, tasks, schedule, routines, subscriptions, memory...) lives here |
| Cloud data | Supabase Postgres, table `sebastian_users` (`id`, `profile`, `data` JSON) | The whole client store is pushed and pulled as **one JSON document per user** |
| Server tables | `push_subscriptions`, `push_jobs`, `notify_jobs`, `waitlist` | SQL files in the repo root. **The `sebastian_users` table definition is not in the repo.** |
| Auth | Supabase email and password; legacy local accounts (client-side password hash and salt) when Supabase isn't configured | `middleware.ts` checks the Supabase token on AI routes only when the trial variables are set |
| AI | Groq (OpenAI-compatible API), default `llama-3.3-70b-versatile`; optional vision model; optional OpenAI for coding | The helper is named `claude()` but calls Groq. Structured output is requested in the prompt and parsed with `extractJSON` (**no native tool calling, no schema validation**) |
| Hosting | Vercel (serverless functions, max 45 s) | No long-running server processes |
| Scheduling | External cron-job.org calls `/api/push/run` every 5 minutes | Sends due push notifications and reminder emails |
| Notifications | Web Push (VAPID) with Sebastian's own service worker at `/sebastian/`; Pushify pixel at the root for broadcasts; email via Gmail SMTP or Resend | |
| Browser extension | Sebastian Companion 1.1 (Chrome/Edge, Manifest V3) | Saves unfinished pages; on-page assistant; fills basic form fields in the **user's own** browser |
| Slack | Separate Bolt for Python project in `slack-agent/` | Calls `/api/slack/agent`, protected by a shared secret |
| Analytics | Google Analytics 4 (Consent Mode) and Vercel Analytics | |
| Tests | **None in the repository** | Development testing was done with throwaway Playwright scripts |
| Monitoring | Vercel function logs and `console` only | No Sentry or OpenTelemetry |

## 3. Frontend structure

- `src/app/(app)/*`: the signed-in app: Home, Chat, Schedule (Plan my time, Calendar, Routines), Daily briefing,
  For you, Your apps, Email, Travel, Booking, Discover, Recipes, Fashion, Finance, News, History, Settings.
- `src/app/welcome`, `blog`, `privacy`, `(auth)/login`, `(auth)/signup`: public pages.
- `src/components/shell/AppShell.tsx`: mounts the always-on client services: `AgentEngine`, `TaskDock`,
  `ClashDialog`, `BriefingPrompt`, `WhatsNew`, `Reminders`, `CompanionBridge`, `CloudSync`, `TrialGate`, push and email sync.
- Voice: `components/voice/VoiceAgent.tsx` (voice concierge with its own task list in `lib/agentTasks.ts` and
  `voice/runTask.ts`), `VoiceButton`, browser speech recognition and ElevenLabs or browser text-to-speech.

## 4. The agent today

| Part | Where it runs | What it does |
|---|---|---|
| Planner | Server: `/api/agent/plan` | Turns a request into up to 7 steps using a fixed tool list (JSON in the prompt; filtered to allowed tools) |
| Task engine | **Browser**: `lib/agent.ts` | Stores tasks in the client store, runs safe steps, pauses on "critical" steps, executes tools by calling other API routes or browser actions |
| Approvals | **Browser**: `CRITICAL_TOOLS` set and `TaskCard` UI | Enforced by the client only |
| Ask-you questions and replanning | Browser and planner | Pauses for an answer, then replans the remaining steps |
| Watchers (`AgentEngine`) | **Browser**, on timers (30 s and 10 min) | Routines, clashes (including Google Calendar), subscriptions due, daily briefing, evening suggestions |
| Voice concierge tasks | Browser: separate task system (`agentTasks`, `runTask`) | Overlaps with the task engine |
| Browser actions | Companion extension, in the user's own browser | Opens sites, shows the bow tie, fills basic fields, answers questions about the page (`/api/browse`) |

## 5. Data flow (current)

```text
Browser (Zustand store in localStorage)
   |-- reads/writes everything locally
   |-- CloudSync: whole JSON document <-> Supabase sebastian_users.data (last write wins)
   |-- calls /api/* for AI, search, photos, email, calendar (Google tokens live in sessionStorage)
   |-- AgentEngine timers: watchers run only while a tab is open
Server (Vercel functions)
   |-- stateless AI and API proxies
   |-- push_jobs and notify_jobs: synced from the browser; sent by the cron every 5 minutes
cron-job.org --> /api/push/run --> push notifications and reminder emails
```

## 6. Integrations (summary; detail in EXISTING_CAPABILITIES.md)

Google (Gmail send/read and Calendar via browser-only one-hour tokens; Maps/Places via server key), Groq,
ElevenLabs, YouTube Data API, Wikipedia, Unsplash, Openverse, news sources (RSS and pages), Supabase,
Paynow and PayPal (Sebastian's own subscriptions), Resend or Gmail SMTP, Web Push, Pushify (broadcasts only),
Google Analytics, Slack (separate process), Companion browser extension.

## 7. Key architectural findings

1. **Execution is client-side.** Tasks, approvals and watchers run in the browser tab and stop when it closes.
2. **Delegated access is short-lived and browser-bound.** Google tokens last about an hour and exist only in
   `sessionStorage`; the server never holds a refresh token, so it cannot act for the user in the background.
3. **No server-side permission enforcement or audit trail.** The server would execute any request it receives
   from a signed-in browser; approvals and risk levels are a user-interface convention.
4. **One JSON document per user** is the system of record, synced with last-write-wins. Two open devices can
   overwrite each other, and nothing can be queried server-side (for example "all tasks awaiting approval").
5. **Two task systems** (voice concierge and Tasks) with overlapping responsibilities.
6. **No automated tests or monitoring**, so regressions are found by hand.
