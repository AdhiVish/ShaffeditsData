// Shared Supabase client and sign-in helpers for login.html and index.html.
// Needs the supabase-js script and js/config.js loaded first.
(function () {
  var cfg = window.SHAFF_CONFIG || {};
  var sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey, {
    auth: {
      // Same as the demo: closing the tab signs you out.
      storage: window.sessionStorage,
      persistSession: true,
      autoRefreshToken: true
    }
  });

  // Returns the signed-in user's profile row, or null if not signed in / not set up.
  async function currentProfile() {
    var s = await sb.auth.getSession();
    var user = s.data && s.data.session && s.data.session.user;
    if (!user) return null;
    var r = await sb.from('profiles').select('viewer, display_name, role_title, is_owner').eq('id', user.id).maybeSingle();
    if (r.error) throw r.error;
    return r.data;
  }

  window.Shaff = { sb: sb, currentProfile: currentProfile };
})();
