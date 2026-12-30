# Shaff Edits Work Tracker

Front-end prototype for the agency work tracker. Plain HTML, CSS and JavaScript, no build step.

## Run it

Built with React + TypeScript (Vite). Needs Node.js 20 or newer.

```
npm install
npm run dev      # the real app, connected to Supabase: http://localhost:5173/login
npm run demo     # sample data, no database: http://localhost:5174/login
npm run build    # production files in dist/ (host them anywhere static)
```

**Demo mode** shows the whole app with a sample team and tasks, without touching Supabase. Sign in with a role as the email and any password, e.g. `content-manager@demo`, to see what each role sees (founder, developer, content-manager, video-editor, graphic-designer, meta-ads-manager, social-media-intern). Nothing is saved; reload to reset.

## Pages

One app, one address per page: `/login` (sign-in, Continue with Google, Create account), `/owner` (owner sign-in and one-time setup), `/forgot` (forgot password), `/` (the tracker: Overview, Tasks, Content, Team). Old addresses like `/login.html` still work.

## Files

- `src/config.ts`: Supabase URL and publishable key (safe in the browser; never put the secret key here), Google/Apple switches.
- `src/supa.ts`: Supabase client, roles, and account/task helpers.
- `src/pages/`: Login, Owner and Forgot pages.
- `src/app/`: the tracker. `Tracker.tsx` (sign-in check, header, tabs), `store.tsx` (data and saving), `Overview.tsx`, `Tasks.tsx`, `Content.tsx`, `Team.tsx`, `Reminders.tsx`.
- `src/styles/`: `app.css` (tracker) and `login.css` (sign-in pages).
- `demo/fake-supabase.ts`: sample data for `npm run demo` only.
- `supabase/*.sql`: database tables and security rules (run in the Supabase SQL Editor).

## Hosting

`npm run build`, then upload `dist/` to any static host (AWS Amplify, GitHub Pages, S3, Netlify). The build also writes `dist/404.html` so `/login` and the other pages open on reload. In a sub-folder (e.g. `https://example.com/tracker/`), build with `BASE=/tracker/ npm run build`. On AWS Amplify, add a rewrite: source `</^[^.]+$|\.(?!(css|js|png|svg|ico|woff2?)$)([^.]+$)/>`, target `/index.html`, type 200.

## Accounts (Supabase)

- Anyone can click "New here? Create an account" on the sign-in page and enter their full name, role, phone/WhatsApp, services, work email and password.
- New accounts wait as **pending**. The owner approves or rejects them in the Team tab under "Waiting for approval". Only approved members can open the tracker. Approved members show up on the Team tab and can be assigned tasks. "Remove access" takes it away again.
- The owner can also add a member's work email, name and role in the Team tab under "Add a team member". That person then creates an account on the sign-in page with that email, chooses their own password, and is approved straight away with the details the owner entered. If they had already signed up, adding their email approves them.
- The owner email listed in `owner_emails` in the SQL file (set in `supabase/01_profiles.sql`) is approved automatically as Owner.
- The session lasts until the browser tab is closed.

### One-time setup in the Supabase dashboard

1. SQL Editor > New query > paste `supabase/01_profiles.sql` > Run. Change the owner email in it first if needed. Then do the same with `supabase/02_tasks.sql`, `supabase/03_invites.sql` and `supabase/04_roles_access.sql`, in that order (re-run 03 and 04 after 01).
2. Authentication > URL Configuration: set Site URL to where the tracker runs (for now `http://localhost:5173`) and add `http://localhost:5173/login`, `http://localhost:5173/owner` and `http://localhost:5173/forgot` to Redirect URLs, so confirmation, Google and password-reset links come back here. Add the same pages for the real address when the tracker goes online.
3. The owner creates their account on the sign-in page first, confirms the email, and signs in.

Supabase's built-in email sender only sends a few emails per hour. If confirmations stop arriving, connect your own SMTP (Authentication > Emails) or turn off Confirm email (Authentication > Sign In / Providers > Email). Owner approval still controls who gets in.

### Sign in with Google (Google Workspace)

The "Continue with Google" button is on the sign-in page (`google: true` in `src/config.ts`). It works once Google is switched on in Supabase:

1. Google Cloud Console (signed in with the Workspace admin account) > create a project > APIs & Services > OAuth consent screen: User type **Internal** (only shaffedits.com accounts can use it), app name "Shaff Edits Work Tracker".
2. Credentials > Create credentials > OAuth client ID > Web application. Authorized redirect URI: `https://cpotplthflijyiewjdii.supabase.co/auth/v1/callback`. Copy the Client ID and Client secret.
3. Supabase > Authentication > Sign In / Providers > Google: turn it on, paste the Client ID and secret, Save.

A new Google sign-in creates an account that waits for the owner's approval (its role shows as "Team member"; the owner picks the right role on the member's card in the Team tab). If the owner added that email under "Add a team member" first, they get straight in with that role. `googleDomain` in `src/config.ts` makes Google's account picker show only shaffedits.com accounts.

### Sign in with Apple

Off for now (`apple: false`). It needs a paid Apple Developer account (99 USD a year) to create a Services ID and key, then Supabase > Authentication > Sign In / Providers > Apple. After that, set `apple: true`.

### Forgot password

"Forgot password?" on the member and owner sign-in pages opens `/forgot`. Supabase emails a one-time link; it opens `/forgot` again to choose a new password. Google sign-ins have no password to reset. The built-in email sender limit above applies to these emails too.

## Reminders

- A bell in the header shows how many tasks are overdue or due today (red when something is overdue). Tap it for three lists: Overdue, Due today, Coming up (next 3 days). Tap a task to open it.
- Members see their own tasks; the owner sees everyone's.
- Once a day, on first opening the tracker, a pop-up sums it up. "Turn on alerts on this device" in the bell panel also shows a notification on the computer or phone.
- These reminders appear while the tracker is open. Reminders when it is closed (a daily email, or push notifications) need a scheduled job on the server: a next step.

## Pages and navigation

Each section has its own address: `/` Overview, `/tasks` (a task: `/tasks/12`), `/content/ideas` and `/content/copy`, and for the Founder and Developer `/team`, `/team/approvals` and `/team/activity`. Back/Forward and reload keep you where you are. Computers get a side rail; phones a floating dock at the bottom.

## Activity (sign-in and sign-out times)

Team > Activity shows, for each member, when they signed in and out today, how long they stayed, whether they are online now, and their device, plus a log for the last 7 or 30 days. Run `supabase/05_activity.sql` once to switch it on. Times come from the database clock. If someone closes the app without signing out, it shows when they were last seen. Members can only ever see their own times; the Founder and Developer see everyone's.

## Content (ideation and copywriting)

Content is shared with the whole team in the database. Everyone approved can read it and copy text; only the **Content Manager** (and the Founder and Developer) can add, edit, move to copywriting or delete. Run `supabase/07_content.sql` once. Anything saved in a browser before that is moved into the database automatically the first time the Content Manager (or Founder/Developer) opens the app there.

## Client calendars (owner only)

**Client calendar** in the side rail (`/client-calendar`) belongs to **hi@shaffedits.com** alone. No other account sees it in the menu, and opening the address as anyone else lands on Overview. The database enforces this too (`supabase/11_client_calendar.sql`): every other Founder, the Developer, the Content Manager, members and visitors who aren't signed in get no calendars back, and any change they try is refused. The check reads the email from the account itself and from the sign-in token, and needs a confirmed email and an approved owner profile.

- **Calendars:** one per client, **3, 6, 9 or 12 months** from the first month you pick (choose under Length; change it later with the Length picker on the calendar: longer adds months, shorter deletes the months that drop off after asking), W1 to W4. Each week starts with 5 posts (Reel, Static, Reel, Carousel, Stories). **+ Add post** adds up to 10 a week; **Delete post** removes one. **Delete calendar** removes the whole calendar.
- **Each post:** content type, reel name / title, reel date (shoot / edit day, internal), posting date, caption, description or notes, status (Planned, In progress, Ready for review, Approved, Posted).
- **Views:** **Month** (the W1 to W4 grid), **Week** (one week's posts as cards) and **Day** (what's posting or being shot that day, with previous / next day).
- **Saving:** edits stay a draft (blue dot) until **Save changes**. Adding or deleting a post saves straight away.
- **Sharing (optional, off by default):** **Share with client** turns on a private read-only link (`/share#...`) for that one calendar. It shows title, posting date, caption, notes and status. It never shows the reel date or anything about the team. **New link** or **Stop sharing** cuts the old link off at once. **Download Client Calendar PDF** (preview first) builds an A4 PDF from the saved calendar.

Setup: run `supabase/11_client_calendar.sql` once in the SQL Editor (after `07_content.sql`). It is safe to run again, and it replaces the rules from the earlier version of the file. The last result row, `owner_account`, should say `ready`. If it says `missing`, create or sign in to hi@shaffedits.com now: with Confirm email switched off, whoever registers that address first becomes its owner.

## Attendance (Punch in / Punch out)

Every teammate has a small **Punch in** button in the top bar on every page, with the live time next to it. While punched in it shows a live timer and a status they can change: Working, In a meeting, Break, Lunch or Personal time (Break, Lunch and Personal time count as time away). **Attendance** shows each teammate their own calendar (Month or Year view, January 2026 to three years ahead, with the punch-in time on each day): days present, hours worked, leave days, and a timeline of each day.

Anyone still punched in at **6:30 pm India time** is punched out automatically at 18:30, and that day is marked "auto punched out". This runs on the server every 15 minutes (pg_cron) and also whenever someone opens the app.

Only **owner accounts** (owner_emails) see the team pages: `/attendance` (who is working, in a meeting, away, or not in yet) and `/attendance/calendars` (everyone's month at a glance plus each person's calendar). Not even the Developer can see other people's attendance. Run `supabase/06_attendance.sql` once to switch it on.

## Leave

Teammates apply under **Attendance > Leave** (`/attendance/leave`): dates (from/to), type (**Planned**, **Unplanned** or **Sick**) and a reason explaining why. Every request goes to the Founder, who sees **Attendance > Leave requests** (`/attendance/requests`, owner accounts only) with Approve and Deny (and an optional note). Approved leave shows on the teammate's calendar and the owner's calendars and Today board; requests waiting for approval show striped. Teammates can withdraw a request while it is waiting. Run `supabase/08_leave.sql` once.

## Roles

| Role | Sees | Can assign tasks |
|---|---|---|
| Founder (owner email) | Everything, approves accounts | To anyone |
| Developer | Everything, approves accounts | To anyone |
| Content Manager | Tasks they assigned, plus their own | To anyone |
| Video Editor | Tasks for them or their role | Only themselves |
| Graphic Designer | Tasks for them or their role | Only themselves |
| Meta Ads Manager | Tasks for them or their role | Only themselves |
| Social Media Intern | Tasks for them or their role | Only themselves |

- A task can be for a **role** ("For role"), a **person** ("Assigned to"), or both. Everyone with that role sees a role task; the person who assigned it always does too. Picking a person fills in their role.
- Someone who gets a role task can tap **I'll take it** to put their name on it. Only the Founder, Developer and Content Manager can hand a task to someone else.
- Only whoever created a task, the Founder or the Developer can delete it.
- The sign-up form offers the four roles that receive tasks. Give Developer and Content Manager under "Add a team member", or with the role picker on the member's card in the Team tab. Founder comes only from the owner email.
- All of this is enforced in the database (`04_roles_access.sql`), not just hidden in the app.

## Tasks and comments

- Stored in Supabase, so everyone sees the same tasks. Changes save about half a second after you stop typing; switching back to the tab reloads the latest.
- Who sees and edits which task follows the Roles table above. The database enforces this.
- Anyone who can see a task can comment on it. You can delete your own comments; the owner can delete any.

## Known limits (next steps)


- Content (`shaff-content-v4`) is still saved in each browser's localStorage, so team members do not see each other's content yet. Tasks saved in a browser before the move (`shaff-tasks-v3`) are not copied over.
- The tracker starts empty. Team members come from approved accounts; clients are typed in on each task or content entry.

## Google Calendar and meetings

Tasks, meetings and approved leave go straight into each person's own Google Calendar, with reminders.

- **Connect:** each teammate taps **Connect Google Calendar** (Overview banner, side rail, or account menu) once and allows access with their @shaffedits.com account.
- **Tasks:** due date + optional time (empty = 10:00 am) + reminder. The assignee gets a 30-minute calendar event; changes and deletes follow.
- **Meetings:** Tasks › Meetings (`/tasks/meetings`). The Founder, Developer and Content Manager schedule them; attendees get a Google invite with a Meet link (switch off for in-person).
- **Leave:** approved leave shows as an all-day "On leave" block.

Setup (once):
1. Run `supabase/09_calendar.sql` in the SQL Editor.
2. Google Cloud › APIs & Services › Library › **Google Calendar API** › Enable.
3. Google Auth Platform › Data Access › add scope `.../auth/calendar.events`. Audience › **Make internal**.
4. Google Auth Platform › Clients › your Web client › Authorized redirect URIs › add `http://localhost:5173/gcal` (and later `https://<live address>/gcal`).
5. Supabase › Edge Functions › Secrets: add `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` (same Web client as Google sign-in) and `APP_URL` (`http://localhost:5173` for now).
6. Supabase › Edge Functions › Deploy a new function › Via editor › name it `gcal` › paste `supabase/functions/gcal/index.ts` › Deploy.

The Google permission (refresh token) is stored only in `google_tokens`, which the browser cannot read.

## Chat box

The round button in the corner answers questions from the tracker's own data: tasks, ideas and copy, clients, leads, meetings, leave, attendance, proposals and the team. `src/app/chatAnswers.ts` works out the answer in the browser by recognising names, dates, statuses and topics. There is no AI service, key, cost or setup, and nothing is sent out. It reads with the signed-in person's own access, cannot change anything, does not look at salaries or expenses, and says so when something is not in the tracker. To teach it new words, edit the lists at the top of that file.

## Phone app and notifications

The tracker installs like an app (home screen icon, full screen) and sends push notifications,
even when it is closed: new task for you or your role, status changes, comments, leave requests
and decisions, meeting invites and changes, new sign-ups to approve, task due soon (at the
task's reminder time, or 9:30 am on the due day) and meeting starting soon.

- **Install:** Android / computer: **Install app** (side rail or account menu). iPhone: Safari ›
  Share › **Add to Home Screen** (the app shows these steps). iPhone push only works from the
  installed app (Apple's rule, iOS 16.4+).
- **Turn on:** each person taps **Turn on notifications** once per device.

One-time setup:
1. Run `supabase/10_push.sql` in the SQL Editor (creates the outbox, triggers and a 5-minute job).
2. Edge Functions › **Deploy a new function** › name `push`, paste `supabase/functions/push/index.ts`,
   and turn **Verify JWT** OFF in its settings (the database calls it without a key).
3. Edge Functions › Secrets › add `VAPID_PRIVATE_KEY` (the private half of the key pair whose public
   half is `vapidPublicKey` in `src/config.ts`). Never commit it.
