# Sebastian paywall: setup guide

Free users get a small allowance of each premium feature; after that, the paywall asks them to unlock
**Sebastian Premium ($20 for 30 days)**. Everything is enforced on the server. Your admin account
(`kimberlyrmunyoro@gmail.com`) is never limited.

## What's limited (free allowance, editable in the database)

| Feature | Free | Premium |
|---|---|---|
| Recipes | 5 a month | Unlimited |
| Booking | 3 a month | Unlimited |
| Travel plans | 3 a month | Unlimited |
| Discover searches | 10 a month | Unlimited |
| Finance | 5 a month | Unlimited |
| Fashion | 5 a month | Unlimited |
| Chat messages | 25 a day | 500 a day (fair use) |
| Messages in one chat | 20, then "start a new chat" | 200 |

## Steps (PowerShell)

1. Go to the project and extract the update:
   ```powershell
   cd "C:\Users\KIMBERLY R. MUNYORO\Downloads\sebastian-ai\sebastian"
   Expand-Archive -Path "$HOME\Downloads\sebastian-paywall.zip" -DestinationPath . -Force
   ```
2. Run the tests (they should end with **39 passed**):
   ```powershell
   npm test
   ```
3. Create the paywall tables: open the file, copy everything, and run it in Supabase's **SQL Editor**:
   ```powershell
   notepad supabase\migrations\20261125000000_paywall.sql
   ```
4. Check your payment settings in `.env.local` (and the same in Vercel):
   ```powershell
   Select-String -Path .env.local -Pattern "PAYNOW_|PAYPAL_|BILLING_SECRET|SUPABASE_SERVICE_ROLE_KEY"
   ```
   You need `PAYNOW_INTEGRATION_ID`, `PAYNOW_INTEGRATION_KEY`, `PAYNOW_AUTH_EMAIL`, `PAYPAL_CLIENT_ID`,
   `PAYPAL_CLIENT_SECRET`, `PAYPAL_ENV`, `BILLING_SECRET` and `SUPABASE_SERVICE_ROLE_KEY`.
5. Optional settings:
   ```dotenv
   # More admin accounts (comma-separated). Default: kimberlyrmunyoro@gmail.com
   ADMIN_EMAILS=kimberlyrmunyoro@gmail.com
   # Switch the paywall off (for example while testing): false. Default: on.
   PAYWALL_ENABLED=true
   ```
6. Build and publish:
   ```powershell
   Remove-Item -Recurse -Force .next
   npm run build
   git add -A
   git commit -m "Paywall"
   git push
   ```

## Getting paid into your accounts

- **Paynow (EcoCash and cards):** the money goes to the Paynow merchant account that owns
  `PAYNOW_INTEGRATION_ID` and `PAYNOW_INTEGRATION_KEY`. In Paynow, make sure the integration is
  **live** (not test mode) and your bank account is linked for settlements.
- **PayPal:** the money goes to the PayPal Business account that owns the app. For real payments:
  1. At **developer.paypal.com**, switch to **Live**, open or create your app, and copy its **live**
     Client ID and Secret.
  2. In Vercel, set `PAYPAL_CLIENT_ID` and `PAYPAL_CLIENT_SECRET` to the live values and
     `PAYPAL_ENV=live`, then **Redeploy**.
  (With `PAYPAL_ENV=sandbox`, payments are pretend: good for testing, but no money arrives.)

## Changing prices and limits (no deployment needed)

Run these in Supabase's SQL Editor:
```sql
-- Price: $25 for 30 days
update public.billing_plans set price = 25.00, period_days = 30 where id = 'premium';
-- One-off payment that never expires
update public.billing_plans set period_days = null where id = 'premium';
-- Free allowances
update public.feature_limits set free_quota = 10 where feature = 'recipes';
update public.feature_limits set free_quota = 40 where feature = 'chat';
```
Changes apply within a minute.

## Managing users

```sql
-- Give someone Premium for 30 days (a gift or a support case)
insert into public.entitlements (user_id, plan_id, source, valid_until, note)
select id, 'premium', 'admin', now() + interval '30 days', 'Gift' from auth.users where email = 'person@example.com';
-- Remove Premium (for example after a refund)
update public.entitlements set status = 'refunded' where user_id = (select id from auth.users where email = 'person@example.com') and status = 'active';
-- Recent payments
select p.confirmed_at, u.email, p.provider, p.amount, p.currency, p.ref from public.payments p join auth.users u on u.id = p.user_id order by p.confirmed_at desc limit 20;
```

## The 7-day trial setting

The older 7-day trial (`NEXT_PUBLIC_TRIAL_DAYS` and `NEXT_PUBLIC_TRIAL_END_DATE`) blocks **everything**
when it ends. With the paywall, free users keep a small allowance instead. Unless you want both,
**delete those two variables in Vercel** and redeploy.

## Check it live

1. Sign in as a **test account** (not your admin email). Generate recipes until the paywall appears.
2. Settings → Package shows **Free** and your usage.
3. Pay $20 (start with PayPal sandbox if you like). After the payment is confirmed, Settings shows
   **Premium until [date]**, and recipes work again.
4. Chat 20 times in one conversation: Sebastian asks you to start a new chat.
5. Sign in as **kimberlyrmunyoro@gmail.com**: Settings shows **Admin: never limited**.
