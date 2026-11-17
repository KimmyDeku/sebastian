# Sebastian: Existing Capabilities

Status key: **Works** (works when configured), **Partial** (works with important limits), **Advisory**
(produces information or drafts only; no external action), **Hand-off** (prepares and opens a website or
app; the user completes the action).

"Real action" means Sebastian changes something outside Sebastian (sends, creates, moves, pays).
"Verified" means Sebastian independently confirms the result afterwards.

## Conversation and reasoning

| Capability | Status | Mechanism | Real action | Verified | Notes |
|---|---|---|---|---|---|
| Chat with memory context | Works | Groq LLM, `/api/chat` | No | n/a | Memory summary and facts injected into prompts |
| Voice concierge | Works | Browser speech + ElevenLabs/browser TTS | Some (see tasks) | No | Separate task list from the Tasks engine |
| Task planning with approvals | Partial | `/api/agent/plan` + **browser** task engine | Yes (calendar, reminders) | No | Runs only while a tab is open; approvals enforced in the UI only |
| Ask-you questions and replanning | Works | Planner + task engine | No | n/a | |
| "Download" trigger | Works | Browser file generation, `/api/download` | Saves files to device | n/a | Refuses social/streaming video sites |

## Scheduling

| Capability | Status | Mechanism | Real action | Verified | Notes |
|---|---|---|---|---|---|
| Schedule, routines, reminders | Works | Client store; push and email via cron | Notifications | n/a | |
| Google Calendar: read, add, move | Partial | Official Calendar API, **browser token (about 1 hour)** | Yes | No | Fails silently in the background once the token expires; changes saved later (`gsync.ts`) |
| Clash detection and spoken rescheduling | Partial | Browser watcher | Yes (moves events) | No | Only while a tab is open; guest events correctly refused |
| Daily briefing | Partial | Browser watcher + `/api/briefing` | Notification and email | n/a | Prepared only when a tab is open at or after the chosen time |
| Push notifications | Works | Web Push + cron | Yes | Delivery not confirmed | Needs VAPID keys and the external cron |
| Email notifications | Works | `notify_jobs` + cron + Gmail SMTP/Resend | Yes | Send accepted, not delivery | Needs service role key and mail settings |

## Communication

| Capability | Status | Mechanism | Real action | Verified | Notes |
|---|---|---|---|---|---|
| Gmail: read, triage, draft, send | Partial | Official Gmail API, **browser token** | Yes (send after user confirms) | No | `gmail.readonly` and `gmail.send` are restricted scopes: Google verification and a security assessment are needed beyond 100 users |
| Follow-up tracking | Partial | Client store | No | n/a | Reminders only |
| Slack | Works | Separate Bolt app, `/api/slack/agent` | Replies in Slack | n/a | Advisory only; cannot see the user's Sebastian account |
| Your apps (Slack, Telegram, WhatsApp, Instagram, Facebook, X, MCP) | Not built | n/a | No | n/a | Shown as "Coming soon" or "Not available" |

## Travel, booking, discovery

| Capability | Status | Mechanism | Real action | Verified | Notes |
|---|---|---|---|---|---|
| Itinerary planning | Advisory | LLM + Wikipedia + YouTube + Google Places | No | n/a | Attractions and activities from Places; add as must-sees |
| Booking (stays, restaurants...) | Hand-off | Places search, partner links, guest form | **No reservation is created by Sebastian** | No | The user completes bookings on the provider's site |
| Discover nearby | Works | Google Places | No | n/a | |
| Photos for places, dishes, destinations | Works | Google, Wikipedia, Unsplash, Openverse | No | n/a | Credited |

## Lifestyle and finance

| Capability | Status | Mechanism | Real action | Verified | Notes |
|---|---|---|---|---|---|
| Recipes (generate, import from links) | Advisory | LLM, YouTube/TikTok oEmbed | No | n/a | |
| Fashion ideas | Advisory | LLM | No | n/a | |
| Finance tracking, plans | Advisory | Client store, LLM | No | n/a | |
| Subscriptions tracker | Partial | Client store, calendar entries, reminders | Records payments locally | n/a | **No payment is made by Sebastian**; pay links are hand-offs |
| For you suggestions and news | Partial | LLM + news sources | No | n/a | Runs in the browser in the evening |
| Memory (profile, facts, preferences) | Partial | `/api/memory` summarisation into the client store | No | n/a | No semantic retrieval; stored inside the JSON document |

## Browser and devices

| Capability | Status | Mechanism | Real action | Verified | Notes |
|---|---|---|---|---|---|
| Companion extension: unfinished pages | Works | Extension storage + page bridge | No | n/a | |
| Companion: on-page voice assistant | Works | Extension + `/api/browse` | No | n/a | Chrome and Edge; microphone per site |
| Companion: form filling | Partial | Extension content script, user's own browser | Fills fields only; **never submits** | Fields highlighted for the user | No cloud browser; only while the user's browser is open |
| Shopping help | Hand-off | Store searches + on-page assistant | No | n/a | The user adds to cart and pays |

## Sebastian's own business

| Capability | Status | Notes |
|---|---|---|
| Paynow and PayPal billing for Sebastian plans | Works with configuration | Not used for users' third-party payments |
| Trial gate, waitlist, contact form, landing page, News/blog | Works | |
| Analytics (GA4 Consent Mode, Vercel) | Works | |

## What does not exist yet (often assumed)

- A server-side task store, worker or durable workflow engine.
- Server-held, refreshable OAuth connections (Google, Slack or others).
- A server-enforced permission gateway, risk classification or audit log.
- A cloud browser for websites without APIs (only the user's own browser via the extension).
- MCP client or servers; Composio.
- Semantic (vector) memory.
- Automated tests, evaluations and error monitoring.
