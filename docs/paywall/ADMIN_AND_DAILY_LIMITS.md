# Daily limits, the admin console and feedback: setup

## 1. Install (PowerShell)
```powershell
cd "C:\Users\KIMBERLY R. MUNYORO\Downloads\sebastian-ai\sebastian"
Expand-Archive -Path "$HOME\Downloads\sebastian-premium-admin.zip" -DestinationPath . -Force
npm test
```
`npm test` should end with **45 passed**.

## 2. Database (Supabase → SQL Editor)
Run these in order (both are safe to run again):
1. `supabase/migrations/20261125000000_paywall.sql` (skip if you already ran it)
2. `supabase/migrations/20261201000000_daily_limits_admin_feedback.sql`

## 3. Admin settings (`.env.local` and Vercel)
```dotenv
ADMIN_EMAIL=kimberlyrmunyoro@gmail.com
ADMIN_PASSWORD=choose-a-long-password-of-12-or-more-characters
```
- The password must be **at least 12 characters**; otherwise the admin console stays locked.
- Never use `NEXT_PUBLIC_` for these: they must stay on the server.
- Changing `ADMIN_PASSWORD` signs out every admin session.
- Add both in Vercel → Settings → Environment Variables, then **Redeploy**.

Open **/admin** (for example `https://sebastianai.co.zw/admin`) and sign in. Nothing in the app links
there. After 5 wrong attempts from one connection, sign-in locks for 15 minutes.

Your own account (the `ADMIN_EMAIL` address) is never limited when you use Sebastian normally.

## 4. Free daily limits (change any time in /admin → Price and limits)
| Feature | Free per day | Premium |
|---|---|---|
| Recipes | 3 | Unlimited |
| Booking | 3 | Unlimited |
| Travel plans | 2 | Unlimited |
| Discover searches | 5 | Unlimited |
| Finance | 3 | Unlimited |
| Fashion | 3 | Unlimited |
| Chat messages | 25 | 500 (fair use) |

A limit reopens **24 hours after the moment it was reached**. Sebastian tells the user the exact time,
in their own timezone, and offers Premium ($20 for 30 days).

## 5. Feedback
Users see the feedback popup now and then (after 4 visits over at least 2 days; "Not now" waits 14
days; after sending, 90 days), and any time from **Settings → Support → Share feedback**. Responses are
saved in the `user_feedback` table and shown in **/admin → Feedback**.

## 6. Build and publish
```powershell
Remove-Item -Recurse -Force .next
npm run build
git add -A
git commit -m "Daily limits, admin console and feedback"
git push
```
