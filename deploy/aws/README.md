# Moving the tracker backend from Supabase cloud to AWS

The app keeps using Supabase software, but it runs on Shaff Edits' own AWS server at `api.shaffedits.com`.
The website (GitHub Pages) does not change. The Supabase cloud project is kept untouched for at least 2 weeks as a fallback.

1. **AWS account** (Shaff Edits' own) → Lightsail → Create instance: Mumbai, Linux, **Ubuntu 24.04**, size chosen by the boss
   (2 GB $12 or 4 GB $24). Add a **static IP**. Networking tab: allow **HTTPS 443** (keep 22 and 80; open nothing else).
   Snapshots tab: turn on **automatic snapshots**.
2. **DNS** for shaffedits.com: add an **A record** `api` → the static IP.
3. **Google app password** for the email that sends sign-in emails (Google account → Security → App passwords).
4. On the server (Lightsail → Connect using SSH):
   `curl -fsSLO https://raw.githubusercontent.com/shaffeditsdev-cell/Shaff-tracker/aws-selfhost/deploy/aws/setup.sh && sudo bash setup.sh`
5. Practice copy of the data: `curl -fsSLO https://raw.githubusercontent.com/shaffeditsdev-cell/Shaff-tracker/aws-selfhost/deploy/aws/migrate.sh && sudo bash migrate.sh`
   (the live app keeps using the cloud meanwhile).
6. Google Cloud console → the OAuth client → add redirect URI `https://api.shaffedits.com/auth/v1/callback`.
7. Check the sign-in settings match the cloud's (Supabase dashboard > Authentication: confirm email, sign-ups,
   password rules, email templates) before switch-over.
8. **Switch-over (evening, team told in advance, nobody using the app):** `sudo bash migrate.sh --final`, then in the
   cloud's SQL editor `select cron.unschedule(jobname) from cron.job;` (stops double reminders/punch-outs). Claude then
   changes `src/config.ts` to the new address + key, bumps the app's cache name and deploys. Everyone signs in once more.
   Going back = revert that one commit and re-schedule the cloud jobs.

Checks after switch-over: password sign-in, Google sign-in, forgot-password email, punch in + auto punch-out,
a phone notification, Connect Google (Calendar + Drive), Business page.
