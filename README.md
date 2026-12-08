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

**Demo mode** shows the whole app with a sample team and tasks, without touching Supabase. Sign in with a first name as the email and any password, e.g. `juhainah@shaffedits.com`, to see what each role sees (shafeeq, adhi, juhainah, rukshandha, sadeeya, shoaib, rifa, sanah). Nothing is saved; reload to reset.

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
- The owner email listed in `owner_emails` in the SQL file (currently shaffedits.dev@gmail.com and shafeeq@shaffedits.com) is approved automatically as Owner.
- The session lasts until the browser tab is closed.

### One-time setup in the Supabase dashboard

1. SQL Editor > New query > paste `supabase/01_profiles.sql` > Run. Change the owner email in it first if needed. Then do the same with `supabase/02_tasks.sql`, `supabase/03_invites.sql` and `supabase/04_roles_access.sql`, in that order (re-run 03 and 04 after 01).
2. Authentication > URL Configuration: set Site URL to where the tracker runs (for now `http://localhost:5173`) and add `http://localhost:5173/login`, `http://localhost:5173/owner` and `http://localhost:5173/forgot` to Redirect URLs, so confirmation, Google and password-reset links come back here. Add the same pages for the real address when the tracker goes online.
3. The owner creates their account on the sign-in page first, confirms the email, and signs in.

Supabase's built-in email sender only sends a few emails per hour. If confirmations stop arriving, connect your own SMTP (Authentication > Emails) or turn off Confirm email (Authentication > Sign In / Providers > Email). Owner approval still controls who gets in.

### Sign in with Google (Google Workspace)

The "Continue with Google" button is on the sign-in page (`google: true` in `src/config.ts`). It works once Google is switched on in Supabase:

1. Google Cloud Console (signed in with the Workspace admin account) > create a project > APIs & Services > OAuth consent screen: User type **Internal** (only shaffedits.com accounts can use it), app name "Shaff Edits Work Tracker".
2. Credentials > Create credentials > OAuth client ID > Web application. Authorized redirect URI: `https://imhnhhbbmcwhytmblqcp.supabase.co/auth/v1/callback`. Copy the Client ID and Client secret.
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

## Roles

| Role | Who | Sees | Can assign tasks |
|---|---|---|---|
| Founder | Shafeeq (owner email) | Everything, approves accounts | To anyone |
| Developer | Adhi | Everything, approves accounts | To anyone |
| Content Manager | Juhainah | Tasks she assigned, plus her own | To anyone |
| Video Editor | Rukshandha | Tasks for her or her role | Only herself |
| Graphic Designer | Sadeeya | Tasks for her or her role | Only herself |
| Meta Ads Manager | Shoaib | Tasks for him or his role | Only himself |
| Social Media Intern | Rifa, Sanah | Tasks for them or their role | Only themselves |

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
