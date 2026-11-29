# Sebastian Calendar Agent: setup guide

This sets up the new Calendar (`/calendar`): Sebastian's own events, Google Calendar sync, conflict
monitoring, suggested and automatic rescheduling, approvals, reminders and the audit history.

## 1. Install the update and its two packages

```powershell
cd "C:\Users\KIMBERLY R. MUNYORO\Downloads\sebastian-ai\sebastian"
Expand-Archive -Path "$HOME\Downloads\sebastian-calendar-agent.zip" -DestinationPath . -Force
npm install zod@3.23.8
npm install -D vitest@2.1.8
npm pkg set scripts.test="vitest run"
npm test
```
`npm test` should end with **30 passed**.

## 2. Create the database tables (once)

In Supabase, open **SQL Editor**, paste the contents of
`supabase/migrations/20261120000000_calendar_agent.sql`, and click **Run**. It is safe to run again.

## 3. Create the encryption key for Google sign-ins

Sebastian stores each user's Google access **encrypted**. Generate a key in PowerShell:
```powershell
[Convert]::ToBase64String((1..32 | ForEach-Object { Get-Random -Maximum 256 }) -as [byte[]])
```
Keep it secret, and never change it later (stored sign-ins could no longer be read, and users would
have to reconnect).

## 4. Set up Google Cloud (same project as before)

1. **APIs & Services → Library:** enable **Google Calendar API**.
2. **APIs & Services → Credentials** (or **Google Auth Platform → Clients**): open your **web** OAuth client.
   - Copy its **Client secret** (you'll need it below).
   - Under **Authorised redirect URIs**, add exactly:
     `https://sebastianai.co.zw/api/calendar/google/callback`
     (and `http://localhost:3000/api/calendar/google/callback` for testing on your computer).
3. **OAuth consent screen → Data access (scopes):** add
   `.../auth/calendar.readonly`, `.../auth/calendar.events`, `.../auth/calendar.calendarlist.readonly`, `openid`, `email`.
4. While the app is in **Testing**, add each tester's Gmail under **Audience → Test users** (up to 100).
   Before launch, submit the app for **verification** (calendar scopes are "sensitive"; Google reviews them).

## 5. Add the settings (Vercel → Settings → Environment Variables, and `.env.local`)

| Name | Value |
|---|---|
| `GOOGLE_CLIENT_ID` | Your web client ID (the same as `NEXT_PUBLIC_GOOGLE_CLIENT_ID`) |
| `GOOGLE_CLIENT_SECRET` | The client secret from step 4 (server only: never `NEXT_PUBLIC_`) |
| `CALENDAR_TOKEN_KEY` | The key from step 3 |
| `SITE_URL` | `https://sebastianai.co.zw` (in `.env.local`: `http://localhost:3000`) |
| `SUPABASE_SERVICE_ROLE_KEY` | Already set for notifications |
| `CRON_SECRET` | Already set for reminders |

Then **Redeploy** on Vercel.

## 6. Run the calendar's background job

At **cron-job.org**, add a second job, **every 10 minutes**:
```
https://sebastianai.co.zw/api/calendar/cron?key=YOUR_CRON_SECRET
```
It syncs Google Calendar (incremental; a full reconciliation once a day), monitors schedules, sends
reminders and expires old approvals. Opening it in a browser shows `{"ok":true,...}`.

## 7. Build and publish

```powershell
Remove-Item -Recurse -Force .next
npm run build
git add -A
git commit -m "Calendar Agent"
git push
```

## 8. Verify it live (do this before telling anyone it works)

Sign in to Sebastian and open **Calendar** in the side menu.

1. **Native events:** add an event with **New event**; it appears straight away. Edit it, then delete it.
   Try **Or just say it**: "Lunch with Tendai on Friday at 1 at Amanzi".
2. **Connect Google:** click **Sync to Google Calendar → Read and add events**. Approve on Google's page.
   You should return to the Calendar with "Google Calendar is connected, and your events were imported",
   and your Google events in the view (marked **G**).
3. **Two-way:** create an event with **Also add to Google Calendar** ticked. The message should say
   "confirmed in Google Calendar", and the event should appear in Google Calendar itself.
4. **Changes from Google:** rename an event in Google Calendar, wait for the job (or click **Sync now**),
   and check the new name appears.
5. **Conflicts:** create two overlapping events (one marked *Can Sebastian move it? → Yes, if needed*).
   **Needs your attention** should show a suggestion; **Approve** it and check it moved (and in Google).
6. **Autonomy:** in **Preferences**, choose **Move flexible tasks**; create another clash with a flexible
   task more than 2 hours ahead. After the next job run, it should be moved, with an email
   "Schedule optimised", and an entry under **What Sebastian did**.
7. **Guest events:** an event you were invited to can't be moved; Sebastian says why.
8. **Disconnect:** **Disconnect** removes Google events from Sebastian (nothing is deleted in Google),
   and Google shows the access removed at myaccount.google.com/permissions.

If a step fails, note what you saw; the event's **What Sebastian did** list and Vercel's function logs
show the reason.
