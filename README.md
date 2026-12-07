# Shaff Edits Work Tracker

Front-end prototype for the agency work tracker. Plain HTML, CSS and JavaScript, no build step.

## Run it

Serve the folder with any static server (for example VS Code Live Server: right-click `login.html`, Open with Live Server) and open `login.html`.

## Files

- `login.html`: sign-in and Create account. On success it redirects to `index.html`.
- `index.html`: the tracker (Overview, Tasks, Content, Team). Redirects to `login.html` if nobody approved is signed in.
- `css/styles.css`, `js/app.js`: tracker styles and logic.
- `js/config.js`: Supabase URL and publishable key (safe in the browser; never put the secret key here).
- `js/supa.js`: shared Supabase client and account helpers.
- `supabase/01_profiles.sql`: database setup for accounts.

## Accounts (Supabase)

- Anyone can click "New here? Create an account" on the sign-in page and enter their full name, role, phone/WhatsApp, services, work email and password.
- New accounts wait as **pending**. The owner approves or rejects them in the Team tab under "Waiting for approval". Only approved members can open the tracker. Approved members show up on the Team tab and can be assigned tasks. "Remove access" takes it away again.
- The owner email listed in `owner_emails` in the SQL file (currently shaffedits.dev@gmail.com) is approved automatically as Owner.
- The session lasts until the browser tab is closed.

### One-time setup in the Supabase dashboard

1. SQL Editor > New query > paste `supabase/01_profiles.sql` > Run. Change the owner email in it first if needed.
2. Authentication > URL Configuration: set Site URL to where the tracker runs (for now `http://localhost:5500`) and add `http://localhost:5500/login.html` to Redirect URLs, so the confirmation email links back here.
3. The owner creates their account on the sign-in page first, confirms the email, and signs in.

Supabase's built-in email sender only sends a few emails per hour. If confirmations stop arriving, connect your own SMTP (Authentication > Emails) or turn off Confirm email (Authentication > Sign In / Providers > Email). Owner approval still controls who gets in.

## Known limits (next steps)

- Tasks (`shaff-tasks-v3`) and content (`shaff-content-v4`) are still saved in each browser's localStorage, so team members do not see each other's changes yet. Moving them to Supabase is the next step.
- The tracker starts empty. Team members come from approved accounts; clients are typed in on each task or content entry.
