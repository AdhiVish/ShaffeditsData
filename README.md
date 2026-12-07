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

1. Authentication > Users > Add user, for each team member (tick Auto Confirm User). Use the emails in the table below or edit them in the SQL.
2. SQL Editor > New query > paste `supabase/01_profiles.sql` > Run. It links each account to its tracker role and lists everyone at the end.

| Email | Role |
|---|---|
| shafeeq@shaffedits.com | Owner (sees the Team tab and all tasks) |
| rukshanda@shaffedits.com | Content writer |
| juhaina@shaffedits.com | Graphic designer |
| adhi@shaffedits.com | Video editor |
| shuaib@shaffedits.com | Developer |
| sana@shaffedits.com | Meta ads manager |
| rifa@shaffedits.com | Media coordinator |

To add someone later: create the user, add a row to the list in the SQL file, run it again. The session lasts until the tab is closed.

## Known limits (next steps)

- Tasks (`shaff-tasks-v2`) and content (`shaff-content-v3`) are saved in each browser's localStorage, so team members do not see each other's changes. A backend and database are needed for a shared tracker.
- All sample data is in the `RAW` array in `index.html`. Dates are relative to today.
