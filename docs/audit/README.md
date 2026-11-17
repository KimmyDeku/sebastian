# Sebastian: audit documents

Read these before changing the architecture (see CLAUDE.md, sections 3 and 20):

1. `ARCHITECTURE_AUDIT.md`: how Sebastian is built today.
2. `EXISTING_CAPABILITIES.md`: what works, and what really carries out actions.
3. `TECHNICAL_DEBT.md`: problems, with evidence, severity and fixes.
4. `AUTONOMY_GAP_ANALYSIS.md`: gaps against the product standard, and the three most serious obstacles.
5. `IMPLEMENTATION_ROADMAP.md`: the order of work, decisions, accounts needed and risks.

Facts a coding assistant should know about this project:
- Next.js 14 App Router on Vercel; user data is a Zustand store in `localStorage`, synced as one JSON document
  to Supabase `sebastian_users`.
- The AI provider is Groq (the helper `claude()` in `src/lib/server/ai.ts` calls Groq).
- The task engine (`src/lib/agent.ts`) and watchers (`src/components/agent/AgentEngine.tsx`) run in the browser today.
- Google tokens are browser-only (`src/lib/gmail.ts`); the server holds no refresh tokens yet.
- Never bypass CAPTCHAs, bot checks or logins: stop and hand over to the user.
