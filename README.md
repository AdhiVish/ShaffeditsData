# Shaff Edits Work Tracker

Front-end prototype for the agency work tracker. Plain HTML, CSS and JavaScript, no build step.

## Run it

Open `login.html` in a browser, or in VS Code use the Live Server extension (right-click `login.html`, Open with Live Server).

## Files

- `login.html`: sign-in page. On success it redirects to `index.html`.
- `index.html`: the tracker (Overview, Tasks, Content, Team). Redirects to `login.html` if nobody is signed in.

## Demo sign-in

Password for every account: `shaff2026`

| Email | Role |
|---|---|
| shafeeq@shaffedits.com | Owner (sees the Team tab and all tasks) |
| rukshanda@shaffedits.com | Content writer |
| juhaina@shaffedits.com | Graphic designer |
| adhi@shaffedits.com | Video editor |
| shuaib@shaffedits.com | Developer |
| sana@shaffedits.com | Meta ads manager |
| rifa@shaffedits.com | Media coordinator |

The account list (`ACC`) and password (`DEMOPW`) are duplicated at the top of the auth section in both HTML files. The session is stored in `sessionStorage` under `shaff-session`.

## Known limits (next steps)

- Sign-in is a demo. Credentials are readable in the page source. Replace with real auth on a server.
- Tasks (`shaff-tasks-v2`) and content (`shaff-content-v3`) are saved in each browser's localStorage, so team members do not see each other's changes. A backend and database are needed for a shared tracker.
- All sample data is in the `RAW` array in `index.html`. Dates are relative to today.
