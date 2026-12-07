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

  // Demo mode: try the tracker as any team member, with sample data kept in
  // this browser only. It never touches Supabase, so it exposes no real data.
  var DEMO_KEY = 'shaff-demo';
  var DEMO = [
    { viewer: 'Owner', display_name: 'Shafeeq', role_title: 'Owner', is_owner: true },
    { viewer: 'Rukshanda', display_name: 'Rukshanda', role_title: 'Content writer', is_owner: false },
    { viewer: 'Juhaina', display_name: 'Juhaina', role_title: 'Graphic designer', is_owner: false },
    { viewer: 'Adhi', display_name: 'Adhi', role_title: 'Video editor', is_owner: false },
    { viewer: 'Shuaib', display_name: 'Shuaib', role_title: 'Developer', is_owner: false },
    { viewer: 'Sana', display_name: 'Sana', role_title: 'Meta ads manager', is_owner: false },
    { viewer: 'Rifa', display_name: 'Rifa', role_title: 'Media coordinator', is_owner: false }
  ];

  function demoProfile() {
    var v = null;
    try { v = sessionStorage.getItem(DEMO_KEY); } catch (e) {}
    for (var i = 0; i < DEMO.length; i++) {
      if (DEMO[i].viewer === v) return Object.assign({ demo: true }, DEMO[i]);
    }
    return null;
  }

  function startDemo(viewer) {
    try { sessionStorage.setItem(DEMO_KEY, viewer); } catch (e) {}
  }

  function endDemo() {
    try { sessionStorage.removeItem(DEMO_KEY); } catch (e) {}
  }

  // Returns the signed-in user's profile row (or the demo profile), or null.
  async function currentProfile() {
    var d = demoProfile();
    if (d) return d;
    var s = await sb.auth.getSession();
    var user = s.data && s.data.session && s.data.session.user;
    if (!user) return null;
    var r = await sb.from('profiles').select('viewer, display_name, role_title, is_owner').eq('id', user.id).maybeSingle();
    if (r.error) throw r.error;
    return r.data;
  }

  window.Shaff = {
    sb: sb,
    currentProfile: currentProfile,
    DEMO: DEMO,
    startDemo: startDemo,
    endDemo: endDemo
  };
})();
