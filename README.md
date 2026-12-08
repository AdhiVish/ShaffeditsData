# Shaff Edits Work Tracker

Front-end prototype for the agency work tracker. Plain HTML, CSS and JavaScript, no build step.

## Run it

Serve the folder with any static server (for example VS Code Live Server: right-click `login.html`, Open with Live Server) and open `login.html`.

## Files

- `login.html`: sign-in (email + password, or Continue with Google) and Create account. On success it redirects to `index.html`.
- `forgot.html`: Forgot password. Sends a reset link, then lets the person choose a new password.
- `index.html`: the tracker (Overview, Tasks, Content, Team). Redirects to `login.html` if nobody approved is signed in.
- `css/styles.css`, `js/app.js`: tracker styles and logic.
- `js/config.js`: Supabase URL and publishable key (safe in the browser; never put the secret key here).
- `js/supa.js`: shared Supabase client and account helpers.
- `supabase/01_profiles.sql`: database setup for accounts.
- `supabase/02_tasks.sql`: shared tasks and task comments, with access rules.
- `supabase/03_invites.sql`: work emails the owner adds for team members.
- `supabase/04_roles_access.sql`: agency roles, who sees which tasks, and names for Google / Apple sign-ups.

## Accounts (Supabase)

- Anyone can click "New here? Create an account" on the sign-in page and enter their full name, role, phone/WhatsApp, services, work email and password.
- New accounts wait as **pending**. The owner approves or rejects them in the Team tab under "Waiting for approval". Only approved members can open the tracker. Approved members show up on the Team tab and can be assigned tasks. "Remove access" takes it away again.
- The owner can also add a member's work email, name and role in the Team tab under "Add a team member". That person then creates an account on the sign-in page with that email, chooses their own password, and is approved straight away with the details the owner entered. If they had already signed up, adding their email approves them.
- The owner email listed in `owner_emails` in the SQL file (currently shaffedits.dev@gmail.com and shafeeq@shaffedits.com) is approved automatically as Owner.
- The session lasts until the browser tab is closed.

### One-time setup in the Supabase dashboard

1. SQL Editor > New query > paste `supabase/01_profiles.sql` > Run. Change the owner email in it first if needed. Then do the same with `supabase/02_tasks.sql`, `supabase/03_invites.sql` and `supabase/04_roles_access.sql`, in that order (re-run 03 and 04 after 01).
2. Authentication > URL Configuration: set Site URL to where the tracker runs (for now `http://localhost:5500`) and add `http://localhost:5500/login.html` and `http://localhost:5500/forgot.html` to Redirect URLs, so confirmation, Google and password-reset links come back here. Add the same two pages for the real address when the tracker goes online.
3. The owner creates their account on the sign-in page first, confirms the email, and signs in.

Supabase's built-in email sender only sends a few emails per hour. If confirmations stop arriving, connect your own SMTP (Authentication > Emails) or turn off Confirm email (Authentication > Sign In / Providers > Email). Owner approval still controls who gets in.

### Sign in with Google (Google Workspace)

The "Continue with Google" button is on the sign-in page (`google: true` in `js/config.js`). It works once Google is switched on in Supabase:

1. Google Cloud Console (signed in with the Workspace admin account) > create a project > APIs & Services > OAuth consent screen: User type **Internal** (only shaffedits.com accounts can use it), app name "Shaff Edits Work Tracker".
2. Credentials > Create credentials > OAuth client ID > Web application. Authorized redirect URI: `https://imhnhhbbmcwhytmblqcp.supabase.co/auth/v1/callback`. Copy the Client ID and Client secret.
3. Supabase > Authentication > Sign In / Providers > Google: turn it on, paste the Client ID and secret, Save.

A new Google sign-in creates an account that waits for the owner's approval (its role shows as "Team member"; the owner picks the right role on the member's card in the Team tab). If the owner added that email under "Add a team member" first, they get straight in with that role. `googleDomain` in `js/config.js` makes Google's account picker show only shaffedits.com accounts.

### Sign in with Apple

Off for now (`apple: false`). It needs a paid Apple Developer account (99 USD a year) to create a Services ID and key, then Supabase > Authentication > Sign In / Providers > Apple. After that, set `apple: true`.

### Forgot password

"Forgot password?" on the member and owner sign-in pages opens `forgot.html`. Supabase emails a one-time link; it opens `forgot.html` again to choose a new password. Google sign-ins have no password to reset. The built-in email sender limit above applies to these emails too.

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
