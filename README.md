# NEWUU Winter Gala — Mr & Ms NewUU Voting

A responsive, midnight-blue and gold voting site for the NEWUU Winter Gala. Built with Vite + React + Supabase. Includes email OTP verification, one-vote-per-account enforcement, an admin leaderboard, Telegram vote notifications, Telegram admin commands, and CSV export.

## Preview

Run `npm install` then `npm run dev`. Without Supabase environment variables the site opens in preview mode with 13 sample cards; preview votes are local/demo only and are not secure or saved.

## 1. Create Supabase project

1. Create a project at https://supabase.com.
2. Open **SQL Editor** and run all of `supabase/schema.sql`.
3. In **Authentication → URL Configuration**, add your local URL (`http://localhost:5173`) and deployed Vercel URL to the allowed redirect URLs.
4. In **Authentication → Providers → Email**, enable email OTP. Configure the email template to show the token (`{{ .Token }}`) and set a suitable OTP expiry.
5. In **Project Settings → API**, copy Project URL and anon/public key into `.env` (create it from `.env.example`). Never put the service-role key in frontend environment variables.

```env
VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_KEY
```

The database seeds 13 placeholder couples. In Supabase **Table Editor → couples**, replace `name`, `partner_one`, `partner_two`, and `image_url` with the real couple details and photo URLs. Use public image URLs or upload images to a public Supabase Storage bucket. Set `active=false` to hide a couple.

## 2. Make the organizer an admin

1. Deploy the app and sign in once with the organizer's university email.
2. In Supabase SQL Editor run (replace the email):

```sql
update public.profiles set is_admin = true where email = 'organizer@newuu.uz';
```

3. Sign out and sign back in. The Admin dashboard link appears in the footer. From there, choose **Manage couples** to edit all 13 couples and upload their photos directly on the website.

## 3. Telegram bot

1. Create a bot with **@BotFather** and copy its token.
2. Send `/start` to the bot from the organizer Telegram account. Get that private chat ID using a trusted Telegram getUpdates tool or bot setup utility.
3. In Supabase **Edge Functions → Secrets**, set:
   - `TELEGRAM_BOT_TOKEN`
   - `TELEGRAM_ADMIN_CHAT_ID` (the organizer's private chat ID)
   - `TELEGRAM_WEBHOOK_SECRET` (a long random secret)
4. Install the Supabase CLI, log in, link your project, then deploy:

```bash
supabase functions deploy notify-vote
supabase functions deploy telegram-webhook --no-verify-jwt
```

5. Register the bot webhook (replace values):

```bash
curl -X POST "https://api.telegram.org/bot<BOT_TOKEN>/setWebhook" \
  -d "url=https://<PROJECT_REF>.supabase.co/functions/v1/telegram-webhook" \
  -d "secret_token=<TELEGRAM_WEBHOOK_SECRET>"
```

Telegram admin commands in the authorized private chat:
- `/summary` — total votes and couple totals
- `/results` — leaderboard
- `/voters` — voter name and selected couple
- `/export` — CSV file with voter, email, couple, and timestamp

A new vote triggers a notification to the configured admin chat. The Telegram bot token and Supabase service-role key stay on the server, never in the browser.

## 4. Add or update couple photos and names

1. Sign in with the organizer account that has `is_admin=true`.
2. Open **Admin dashboard → Manage couples**.
3. Enter the couple title and both full names.
4. Select the couple photo and wait for the upload confirmation.
5. Press **Save couple details**. Repeat for the remaining couples.

The voting page displays the saved photos and names. Do not share the organizer account with participants.

## 5. Deploy to Vercel

1. Push this folder to a private/public GitHub repository.
2. Import it in Vercel. Framework preset: **Vite**; build command `npm run build`; output directory `dist`.
3. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in Vercel Project → Settings → Environment Variables.
4. Deploy. Add the Vercel URL to Supabase Auth allowed redirect URLs.

## 6. Security notes

- Supabase Auth email OTP verifies control of the email address; it does not independently prove that the address belongs to an enrolled student. If the event is restricted to students, configure an allowed university email domain or use an official student identity list.
- A unique database constraint on `votes.voter_id` enforces one vote per authenticated account even if someone refreshes, opens another browser, or calls the API directly.
- Votes cannot be updated or deleted by participants. Admin results are protected by RLS; bot operations use server-side secrets.
- The client demo mode is only for preview. Do not use it for the live event.
- For a high-stakes election, have the university IT team review the SQL policies, account-verification process, bot access, and data-retention policy before launch.

## Customization

- Colors, typography, snowfall and responsive layouts: `src/style.css`.
- Welcome, registration, voting and admin screens: `src/main.jsx`.
- Couple data and vote constraints: `supabase/schema.sql`.

### If you already set up the earlier version
If the database tables already exist, do not rerun the full `schema.sql` (its original table policies are intended for a fresh setup). Run only `supabase/couple-photo-storage.sql` in Supabase SQL Editor to create the photo bucket and its permissions. Then redeploy this updated frontend.

## Guest voting (one vote per browser)
1. Keep the existing `.env` values (`VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`).
2. In Supabase SQL Editor, run `supabase/device-voting.sql` AFTER the original `supabase/schema.sql`.
3. Restart the Vite server (`Ctrl+C`, then `npm.cmd run dev`).
4. Voters enter their name only; the browser stores a random persistent token and the database enforces one vote per token.

Important limitation: this prevents repeat voting from the same browser profile under normal use. It cannot prove a unique human or device: clearing site data, using private browsing, another browser/device, or manipulating browser storage can bypass it. For a high-stakes election, use an issued one-time code or a verified student roster/ID. The database stores a hash of the browser token, not the raw token. Admin accounts still use the existing Supabase authentication flow.
