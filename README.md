# Shaff Edits Work Tracker

Front-end prototype for the agency work tracker. Plain HTML, CSS and JavaScript, no build step.

## Run it

Open `login.html` in a browser, or in VS Code use the Live Server extension (right-click `login.html`, Open with Live Server).

## Files

- `login.html`: sign-in page. On success it redirects to `index.html`.
- `index.html`: the tracker (Overview, Tasks, Content, Team). Redirects to `login.html` if nobody is signed in.

## Sign-in (Supabase)

Sign-in uses Supabase Auth. Project settings are in `js/config.js` (URL and publishable key, which are safe in the browser). The shared client is in `js/supa.js`.

One-time setup in the Supabase dashboard:

1. SQL Editor > New query > paste `supabase/01_profiles.sql` > Run. Do this first: it holds the team list and refuses sign-ups from any other email.
2. Authentication > URL Configuration: set Site URL to where the tracker runs (for now `http://localhost:5500`) and add `http://localhost:5500/login.html` to Redirect URLs, so the confirmation email links back here.
3. Each person opens the sign-in page, clicks "New here? Create an account", and uses their email from the list below. They confirm through the email Supabase sends, then sign in.

Supabase's built-in email sender only sends a few emails per hour. If confirmations stop arriving, either connect your own SMTP (Authentication > Emails) or turn off Confirm email (Authentication > Sign In / Providers > Email). The team list still blocks other emails either way.

| Email | Role |
|---|---|
| shafeeq@shaffedits.com | Owner (sees the Team tab and all tasks) |
| rukshanda@shaffedits.com | Content writer |
| juhaina@shaffedits.com | Graphic designer |
| adhi@shaffedits.com | Video editor |
| shuaib@shaffedits.com | Developer |
| sana@shaffedits.com | Meta ads manager |
| rifa@shaffedits.com | Media coordinator |

To add someone later: add their row to the team list in the SQL file, run it again, then they create their account. The session lasts until the tab is closed.

## Known limits (next steps)

- Tasks (`shaff-tasks-v2`) and content (`shaff-content-v3`) are saved in each browser's localStorage, so team members do not see each other's changes. A backend and database are needed for a shared tracker.
- All sample data is in the `RAW` array in `index.html`. Dates are relative to today.
