// Shared Supabase client and account helpers for login.html and index.html.
// Needs the supabase-js script and js/config.js loaded first.
(function () {
  var cfg = window.SHAFF_CONFIG || {};
  var sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey, {
    auth: {
      // Closing the tab signs you out.
      storage: window.sessionStorage,
      persistSession: true,
      autoRefreshToken: true
    }
  });

  // Agency roles. Keep in sync with supabase/04_roles_access.sql.
  //   FULL: see and manage everything. ASSIGNERS: can give tasks to anyone.
  //   SIGNUP_ROLES: what people can pick themselves on Create account.
  //   ROLES: what the Founder/Developer can give someone (Founder is never given).
  var FULL = ['Founder', 'Developer'];
  var ASSIGNERS = ['Founder', 'Developer', 'Content Manager'];
  var ROLES = ['Developer', 'Content Manager', 'Video Editor', 'Graphic Designer', 'Meta Ads Manager', 'Social Media Intern'];
  var SIGNUP_ROLES = ['Video Editor', 'Graphic Designer', 'Meta Ads Manager', 'Social Media Intern'];
  var SERVICES = ['Content', 'Design', 'Video', 'Website', 'Meta Ads', 'Google Ads & SEO'];

  var FIELDS = 'id, email, full_name, role_title, phone, services, status, is_owner, viewer, created_at';

  // The signed-in user's profile (any status), or null if not signed in.
  async function currentProfile() {
    var s = await sb.auth.getSession();
    var user = s.data && s.data.session && s.data.session.user;
    if (!user) return null;
    var r = await sb.from('profiles').select(FIELDS).eq('id', user.id).maybeSingle();
    if (r.error) throw r.error;
    return r.data;
  }

  // Owner only (enforced by the database): every member, newest first.
  async function listMembers() {
    var r = await sb.from('profiles').select(FIELDS).order('created_at', { ascending: false });
    if (r.error) throw r.error;
    return r.data || [];
  }

  // Owner only: approve or reject a member.
  async function setMemberStatus(id, status) {
    var s = await sb.auth.getSession();
    var me = s.data && s.data.session && s.data.session.user;
    var r = await sb.from('profiles')
      .update({ status: status, reviewed_at: new Date().toISOString(), reviewed_by: me ? me.id : null })
      .eq('id', id)
      .select('id');
    if (r.error) throw r.error;
    if (!r.data || !r.data.length) throw new Error('Not allowed');
  }

  // Tasks and comments (supabase/02_tasks.sql). The database decides what each
  // person can see: the owner gets every task, a member only their own.
  var TASK_FIELDS = 'id, title, client, service, owner_id, assignee_role, created_by, status, cadence, due, done_on, notes, created_at';
  var COMMENT_FIELDS = 'id, task_id, parent_id, author_id, author_name, body, created_at';

  function must(r) {
    if (r.error) throw r.error;
    return r.data;
  }

  async function listTasks() {
    return must(await sb.from('tasks').select(TASK_FIELDS).order('created_at', { ascending: false })) || [];
  }

  async function listComments() {
    return must(await sb.from('task_comments').select(COMMENT_FIELDS).order('created_at', { ascending: true })) || [];
  }

  async function createTask(row) {
    return must(await sb.from('tasks').insert(row).select(TASK_FIELDS).single());
  }

  async function updateTask(id, patch) {
    var d = must(await sb.from('tasks').update(patch).eq('id', id).select('id'));
    if (!d || !d.length) throw new Error('Not allowed');
  }

  async function deleteTask(id) {
    must(await sb.from('tasks').delete().eq('id', id));
  }

  async function addComment(taskId, body, parentId) {
    return must(await sb.from('task_comments')
      .insert({ task_id: taskId, body: body, parent_id: parentId || null })
      .select(COMMENT_FIELDS).single());
  }

  async function deleteComment(id) {
    must(await sb.from('task_comments').delete().eq('id', id));
  }

  // Owner only (supabase/03_invites.sql): work emails the owner has added.
  // Signing up with one of these emails approves the account straight away.
  var INVITE_FIELDS = 'email, full_name, role_title, phone, services, created_at';

  async function listInvites() {
    return must(await sb.from('member_invites').select(INVITE_FIELDS).order('created_at', { ascending: false })) || [];
  }

  async function addInvite(inv) {
    return must(await sb.from('member_invites').insert(inv).select(INVITE_FIELDS).single());
  }

  async function removeInvite(email) {
    must(await sb.from('member_invites').delete().eq('email', email));
  }

  // Owner only: change a member's role (Google sign-ups arrive without one).
  async function setMemberRole(id, role) {
    var d = must(await sb.from('profiles').update({ role_title: role }).eq('id', id).select('id'));
    if (!d || !d.length) throw new Error('Not allowed');
  }

  // Sign in with Google or Apple. The browser leaves for the provider and comes
  // back to `back` (a page of this site), signed in.
  async function signInWith(provider, back) {
    var opts = { redirectTo: back };
    if (provider === 'google') {
      opts.queryParams = { prompt: 'select_account' };
      if (cfg.googleDomain) opts.queryParams.hd = cfg.googleDomain;
    }
    var r = await sb.auth.signInWithOAuth({ provider: provider, options: opts });
    if (r.error) throw r.error;
  }

  // Forgot password: email a link that opens forgot.html to set a new one.
  async function sendReset(email) {
    var here = location.href.replace(/[^/]*([?#].*)?$/, '');
    var r = await sb.auth.resetPasswordForEmail(email, { redirectTo: here + 'forgot.html' });
    if (r.error) throw r.error;
  }

  // Names and roles of approved team members (everyone signed in may read these).
  async function teamDirectory() {
    return must(await sb.rpc('team_directory')) || [];
  }

  // What a profile may do.
  function isFull(p) { return !!p && (p.is_owner || FULL.indexOf(p.role_title) > -1); }
  function canAssign(p) { return !!p && (p.is_owner || ASSIGNERS.indexOf(p.role_title) > -1); }

  window.Shaff = {
    cfg: cfg,
    SIGNUP_ROLES: SIGNUP_ROLES,
    teamDirectory: teamDirectory,
    isFull: isFull,
    canAssign: canAssign,
    setMemberRole: setMemberRole,
    signInWith: signInWith,
    sendReset: sendReset,
    listInvites: listInvites,
    addInvite: addInvite,
    removeInvite: removeInvite,
    sb: sb,
    ROLES: ROLES,
    SERVICES: SERVICES,
    currentProfile: currentProfile,
    listMembers: listMembers,
    setMemberStatus: setMemberStatus,
    listTasks: listTasks,
    listComments: listComments,
    createTask: createTask,
    updateTask: updateTask,
    deleteTask: deleteTask,
    addComment: addComment,
    deleteComment: deleteComment
  };
})();
