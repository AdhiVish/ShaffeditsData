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

  // Choices on the Create account form. Keep in sync with supabase/01_profiles.sql.
  var ROLES = ['Content writer', 'Graphic designer', 'Video editor', 'Developer', 'Meta ads manager', 'Media coordinator', 'Google Ads & SEO specialist'];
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

  window.Shaff = {
    sb: sb,
    ROLES: ROLES,
    SERVICES: SERVICES,
    currentProfile: currentProfile,
    listMembers: listMembers,
    setMemberStatus: setMemberStatus
  };
})();
