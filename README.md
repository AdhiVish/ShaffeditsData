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
- `supabase/02_tasks.sql`: shared tasks and task comments, with access rules.
- `supabase/03_invites.sql`: work emails the owner adds for team members.

## Accounts (Supabase)

- Anyone can click "New here? Create an account" on the sign-in page and enter their full name, role, phone/WhatsApp, services, work email and password.
- New accounts wait as **pending**. The owner approves or rejects them in the Team tab under "Waiting for approval". Only approved members can open the tracker. Approved members show up on the Team tab and can be assigned tasks. "Remove access" takes it away again.
- The owner can also add a member's work email, name and role in the Team tab under "Add a team member". That person then creates an account on the sign-in page with that email, chooses their own password, and is approved straight away with the details the owner entered. If they had already signed up, adding their email approves them.
- The owner email listed in `owner_emails` in the SQL file (currently shaffedits.dev@gmail.com and shafeeq@shaffedits.com) is approved automatically as Owner.
- The session lasts until the browser tab is closed.

### One-time setup in the Supabase dashboard

1. SQL Editor > New query > paste `supabase/01_profiles.sql` > Run. Change the owner email in it first if needed. Then do the same with `supabase/02_tasks.sql` and `supabase/03_invites.sql`, in that order (re-run 03 after 01).
2. Authentication > URL Configuration: set Site URL to where the tracker runs (for now `http://localhost:5500`) and add `http://localhost:5500/login.html` to Redirect URLs, so the confirmation email links back here.
3. The owner creates their account on the sign-in page first, confirms the email, and signs in.

Supabase's built-in email sender only sends a few emails per hour. If confirmations stop arriving, connect your own SMTP (Authentication > Emails) or turn off Confirm email (Authentication > Sign In / Providers > Email). Owner approval still controls who gets in.

## Tasks and comments

- Stored in Supabase, so everyone sees the same tasks. Changes save about half a second after you stop typing; switching back to the tab reloads the latest.
- The owner sees and edits every task. A member sees and edits only tasks assigned to them, and can add tasks for themselves. The database enforces this.
- Anyone who can see a task can comment on it. You can delete your own comments; the owner can delete any.

## Known limits (next steps)

- Content (`shaff-content-v4`) is still saved in each browser's localStorage, so team members do not see each other's content yet. Tasks saved in a browser before the move (`shaff-tasks-v3`) are not copied over.
- The tracker starts empty. Team members come from approved accounts; clients are typed in on each task or content entry.
