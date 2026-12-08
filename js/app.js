(function () {
  var STAT = ['To do', 'In progress', 'In review', 'Approved', 'Shared with client'];
  var SERV = ['Content', 'Design', 'Video', 'Website', 'Meta Ads', 'Google Ads & SEO'];
  // Team members (name -> role). Filled from approved Supabase accounts at sign-in.
  var PEOPLE = {};
  // How often the work is delivered to the client.
  var CAD = ['Daily', 'Weekly', 'Monthly'];
  // Clients come from the work entered so far (no fixed list).
  function clientList() {
    var seen = {};
    tasks.concat(content || []).forEach(function (x) {
      var c = (x.client || '').trim();
      if (c) seen[c] = true;
    });
    return Object.keys(seen).sort(function (a, b) { return a.localeCompare(b); });
  }

  var tasks = [];
  var content = [];

  var state = {
    tab: 'overview',
    viewer: 'Owner',
    fService: '',
    fPerson: '',
    fStatus: '',
    fClient: '',
    fCad: '',
    fRole: '',
    q: '',
    cClient: '',
    cStatus: '',
    cq: '',
    editId: null,
    delArm: false,
    taskEdit: null,
    cDiv: 'ideation',
    cFormat: '',
    from: null
  };

  // Signed-in profile and, for the owner, everyone with an account (from Supabase).
  var me = null;
  var members = [];
  var membersErr = '';
  var invites = [];

  function ownerName() {
    return me && Shaff.isFull(me) ? me.full_name : 'Owner';
  }

  // Founder and Developer see everything (state.viewer is 'Owner' for them).
  // Founder, Developer and Content Manager can give tasks to anyone.
  function assigner() {
    return Shaff.canAssign(me);
  }

  // Who a task is with, in words: a person, everyone in a role, or both.
  function assignedText(t) {
    if (t.owner && t.role) return esc(t.owner) + '<div class="sub">' + esc(t.role) + '</div>';
    if (t.owner) return esc(t.owner);
    if (t.role) return 'Anyone · ' + esc(t.role);
    return '<span class="sub">Unassigned</span>';
  }

  // Team directory (name, role) for people without full access.
  var directory = [];

  var app = document.getElementById('app');
  var tabsEl = document.getElementById('tabs');
  var now = new Date();

  function fmt(o) {
    var d = new Date(now.getTime() + o * 864e5);
    return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  }

  document.getElementById('stamp').textContent = 'Live status as of ' + now.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });

  function isDone(t) {
    return t.status === STAT[4];
  }

  function isLate(t) {
    return !isDone(t) && t.due < 0;
  }

  function sk(t) {
    return STAT.indexOf(t.status);
  }

  function pill(s) {
    return '<span class="tag st' + STAT.indexOf(s) + '">' + s + '</span>';
  }

  function dueText(t) {
    if (isDone(t)) {
      return fmt(t.done) + (t.done > t.due ? ' <span class="late">(late)</span>' : '');
    }
    if (t.due < 0) return '<span class="late">' + fmt(t.due) + ' · ' + (-t.due) + 'd overdue</span>';
    if (t.due === 0) return 'Today';
    if (t.due === 1) return 'Tomorrow';
    return fmt(t.due);
  }

  // The database already sends each person only the tasks they may see:
  // everything for full access; otherwise their own, their role's, and ones they assigned.
  function scope() {
    return tasks;
  }

  function tabs() {
    var list = [['overview', 'Overview'], ['tasks', 'Tasks'], ['content', 'Content']];
    if (state.viewer === 'Owner') list.push(['team', 'Team']);
    tabsEl.innerHTML = list.map(function (x) {
      return '<button role="tab" data-tab="' + x[0] + '" aria-selected="' + (state.tab === x[0]) + '">' + x[1] + '</button>';
    }).join('');
  }

  tabsEl.onclick = function (e) {
    var b = e.target.closest('button');
    if (!b) return;
    state.tab = b.dataset.tab;
    state.editId = null;
    state.taskEdit = null;
    state.delArm = false;
    state.from = null;
    render(true);
  };

  function stats(list) {
    var done = list.filter(isDone);
    var late = list.filter(isLate);
    var ready = list.filter(function (t) {
      return t.status === 'Approved';
    });
    var on = done.filter(function (t) {
      return t.done <= t.due;
    }).length;
    return {
      total: list.length,
      done: done.length,
      open: list.length - done.length,
      late: late.length,
      ready: ready.length,
      ontime: done.length ? Math.round(on / done.length * 100) : null,
      inprog: list.filter(function (t) {
        return t.status === 'In progress';
      }).length
    };
  }

  function nav(tab, obj) {
    return 'data-nav="' + esc(tab + '|' + Object.keys(obj || {}).map(function (k) {
      return k + '=' + encodeURIComponent(obj[k]);
    }).join('&')) + '"';
  }

  function overview() {
    var L = scope();
    var s = stats(L);
    var mine = state.viewer !== 'Owner';
    var h = hero(L, s, mine) + '<div class="tiles">' +
      tile('Open work', s.open, '', s.inprog + ' in progress', 't-lime', nav('tasks', { fStatus: 'Open' })) +
      tile('Overdue', s.late, '', s.late ? 'Needs a nudge today' : 'All on schedule', 't-white' + (s.late ? ' bad' : ''), nav('tasks', { fStatus: 'Overdue' })) +
      tile('Approved, not shared', s.ready, '', s.ready ? 'Waiting to go to client' : 'Nothing waiting', 't-blue', nav('tasks', { fStatus: 'Approved' })) +
      tile('Shared with client', s.done, ' / ' + s.total, (s.ontime === null ? '' : s.ontime + '% shared on time'), 't-white', nav('tasks', { fStatus: 'Shared with client' })) + '</div>';
    h += '<div class="grid">' + cadPanel(L);
    var counts = STAT.map(function (x) {
      return L.filter(function (t) {
        return t.status === x;
      }).length;
    });
    h += '<section class="panel wide"><h2>Pipeline</h2><div class="stack" role="group" aria-label="Tasks by status">' +
      counts.map(function (c, i) {
        return c ? '<button style="flex:' + c + ';background:var(--s' + i + ')" aria-label="' + STAT[i] + ': ' + c + '" title="' + STAT[i] + ': ' + c + '" ' + nav('tasks', { fStatus: STAT[i] }) + '></button>' : '';
      }).join('') + '</div><div class="legend">' +
      STAT.map(function (x, i) {
        return '<button class="go" ' + nav('tasks', { fStatus: x }) + '><i style="background:var(--s' + i + ')"></i>' + x + ' <b class="num">' + counts[i] + '</b></button>';
      }).join('') + '</div></section>';
    h += '<section class="panel"><h2>Needs attention</h2>' + attention(L) + '</section>';

    function rowsFor(list, key, hasLoad) {
      return list.map(function (v) {
        var l = (hasLoad ? tasks : L).filter(function (t) {
          return t[key] === v;
        });
        if (!l.length) return '';
        var q = stats(l);
        var o = {};
        o[hasLoad ? 'fPerson' : key === 'service' ? 'fService' : 'fClient'] = v;

        function n2(extra) {
          var x = {};
          for (var k in o) x[k] = o[k];
          for (var k2 in extra) x[k2] = extra[k2];
          return nav('tasks', x);
        }

        var late = q.late ? ' · <button class="go late" ' + n2({ fStatus: 'Overdue' }) + '>' + q.late + ' late</button>' : '';
        return '<div class="row"><button class="go" ' + n2({}) + '>' + esc(v) + '</button><div class="meter' + (hasLoad ? ' load' : '') + '"><b style="width:' + (hasLoad ? Math.min(100, q.open / 6 * 100) : q.done / q.total * 100) + '%"></b></div><span class="sub num">' +
          (hasLoad ? '<button class="go" ' + n2({ fStatus: 'Open' }) + '>' + q.open + ' open</button>' : '<button class="go" ' + n2({ fStatus: 'Shared with client' }) + '>' + q.done + '/' + q.total + '</button>') + late + '</span></div>';
      }).join('');
    }

    h += '<section class="panel"><h2>By service</h2>' + orEmpty(rowsFor(SERV, 'service', false), 'No tasks yet.') + '</section>';
    h += recentPanel(L);
    h += contentPanel();
    if (!mine) {
      h += '<section class="panel"><h2>By client</h2>' + orEmpty(rowsFor(clientList(), 'client', false), 'Clients appear here once tasks have a client.') + '</section>';
      h += '<section class="panel"><h2>Team load</h2>' + orEmpty(rowsFor(Object.keys(PEOPLE), 'owner', true), Object.keys(PEOPLE).length ? 'No work assigned yet.' : 'No approved team members yet. Approve sign-ups in the Team tab.') + '</section>';
    }
    return h + '</div>';
  }

  // "Shared with client" split by cadence: Daily, Weekly, Monthly.
  function cadPanel(L) {
    return '<section class="panel wide"><h2>Shared with client by cadence</h2><div class="cad">' + CAD.map(function (c) {
      var l = L.filter(function (t) {
        return t.cadence === c;
      });
      var q = stats(l);
      return '<button class="go cadc" ' + nav('tasks', { fStatus: 'Shared with client', fCad: c }) + ' aria-label="' + c + ': ' + q.done + ' of ' + q.total + ' shared"><span class="ck">' + c + '</span><b class="num">' + q.done + '<small> / ' + q.total + '</small></b><span class="sub">' +
        (q.total ? (q.ontime === null ? 'None shared yet' : q.ontime + '% on time') : 'No ' + c.toLowerCase() + ' tasks') + '</span></button>';
    }).join('') + '</div></section>';
  }

  // People who can be credited for content: the team, the owner, and whoever is set now.
  function authorList(cur) {
    var l = Object.keys(PEOPLE);
    if (me && me.is_owner && l.indexOf(ownerName()) < 0) l.unshift(ownerName());
    if (cur && l.indexOf(cur) < 0) l.unshift(cur);
    return l;
  }

  // Client name box with suggestions from clients already used.
  function clientInput(kind, val, dis) {
    return '<input data-' + kind + '="client" list="clientlist" value="' + esc(val || '') + '" placeholder="Client name" autocomplete="off"' + (dis || '') + '>' +
      '<datalist id="clientlist">' + clientList().map(function (c) { return '<option value="' + esc(c) + '">'; }).join('') + '</datalist>';
  }

  function orEmpty(html, msg) {
    return html || '<p class="empty">' + esc(msg) + '</p>';
  }

  function tile(k, n, suf, s, c, go) {
    return '<button class="tile ' + c + '" ' + go + '><div class="k">' + k + '</div><div class="v num" data-to="' + n + '" data-suf="' + suf + '">' + n + suf + '</div><div class="s">' + s + '</div></button>';
  }

  function attention(L) {
    var l = L.filter(function (t) {
      return isLate(t) || t.status === 'Approved';
    }).sort(function (a, b) {
      return a.due - b.due;
    }).slice(0, 8);
    if (!l.length) return '<p class="empty">Nothing needs attention right now.</p>';
    return l.map(function (t) {
      var late = isLate(t);
      return '<button class="item ' + (late ? 'o' : 'r') + '" ' + nav('tasks', { open: t.id }) + '><div><div class="t">' + esc(t.title || 'Untitled task') + '</div><div class="sub">' + esc(t.client) + ' · ' + esc(t.owner) + '</div></div><div style="text-align:right">' +
        (late ? '<span class="late">' + (-t.due) + 'd overdue</span><div class="sub">' + t.status + '</div>' : '<span class="tag st3">Ready to share</span>') + '</div></button>';
    }).join('');
  }

  function findT(id) {
    for (var i = 0; i < tasks.length; i++) if (tasks[i].id === id) return tasks[i];
    return null;
  }

  function canEditT(t) {
    if (!me) return false;
    return state.viewer === 'Owner' || t.owner_id === me.id || t.created_by === me.id || (!!t.role && t.role === me.role_title);
  }

  // Tasks and comments live in Supabase (supabase/02_tasks.sql), shared by the whole team.
  // In the app a task keeps the person's name in `owner`; the database stores their id.
  var nameById = {};
  var idByName = {};
  var tasksErr = '';

  function isoToOff(x) {
    var q = x.split('-');
    var d = new Date(+q[0], q[1] - 1, +q[2]);
    var t0 = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    return Math.round((d - t0) / 864e5);
  }

  function buildNames() {
    nameById = {};
    idByName = {};
    var list = me && Shaff.isFull(me) ? members : directory.map(function (d) { return Object.assign({ status: 'approved' }, d); });
    if (me && !Shaff.isFull(me) && !list.some(function (m) { return m.id === me.id; })) list.push(me);
    list.forEach(function (m) {
      if (m.is_owner) return;
      nameById[m.id] = m.full_name;
      if (m.status === 'approved') idByName[m.full_name] = m.id;
    });
  }

  function fromRow(r) {
    return {
      id: r.id,
      title: r.title || '',
      client: r.client || '',
      service: r.service,
      owner_id: r.owner_id,
      owner: r.owner_id ? (nameById[r.owner_id] || 'Former member') : '',
      role: r.assignee_role || '',
      created_by: r.created_by,
      status: r.status,
      notes: r.notes || '',
      comments: [],
      due: isoToOff(r.due),
      done: r.done_on ? isoToOff(r.done_on) : null,
      cadence: r.cadence
    };
  }

  function fromComment(c) {
    return {
      id: c.id,
      author: c.author_name || 'Someone',
      author_id: c.author_id,
      text: c.body,
      ts: Date.parse(c.created_at),
      parent: c.parent_id
    };
  }

  async function loadTasks() {
    try {
      var res = await Promise.all([Shaff.listTasks(), Shaff.listComments()]);
      buildNames();
      var list = res[0].map(fromRow);
      var byId = {};
      list.forEach(function (t) { byId[t.id] = t; });
      res[1].forEach(function (c) {
        if (byId[c.task_id]) byId[c.task_id].comments.push(fromComment(c));
      });
      tasks = list;
      tasksErr = '';
    } catch (e) {
      tasksErr = 'Could not load tasks. Check your connection and refresh the page.';
    }
  }

  // Edits are batched per task and sent shortly after you stop typing.
  var pending = {};
  var saveTimer = null;

  function queueT(id, patch) {
    pending[id] = Object.assign(pending[id] || {}, patch);
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flushT, 500);
  }

  async function flushT() {
    clearTimeout(saveTimer);
    var batch = pending;
    pending = {};
    var ids = Object.keys(batch);
    for (var i = 0; i < ids.length; i++) {
      try {
        await Shaff.updateTask(+ids[i], batch[ids[i]]);
        flashSaved();
      } catch (e) {
        toast('Could not save your change. Check your connection and try again.');
      }
    }
  }

  function hasPending() {
    return Object.keys(pending).length > 0;
  }

  // Database columns for a change made in the app.
  function patchFor(t, f) {
    if (f === 'owner' || f === 'role') return { owner_id: idByName[t.owner] || null, assignee_role: t.role || null };
    if (f === 'due') return { due: iso(t.due) };
    if (f === 'status') return { status: t.status, done_on: t.done == null ? null : iso(t.done) };
    var p = {};
    p[f] = t[f];
    return p;
  }

  function flashSaved() {
    var e = document.getElementById('sv');
    if (!e) return;
    e.classList.add('on');
    clearTimeout(window._sv);
    window._sv = setTimeout(function () {
      e.classList.remove('on');
    }, 1400);
  }

  function setTField(f, v) {
    var t = findT(state.taskEdit);
    if (!t || !canEditT(t)) return;
    if (f === 'due') {
      if (!v) return;
      t.due = isoToOff(v);
    } else if (f === 'status') {
      t.status = v;
      t.done = isDone(t) ? 0 : null;
    } else if (f === 'owner') {
      // Picking a person files the task under their role too.
      t.owner = v;
      t.owner_id = idByName[v] || null;
      if (v && PEOPLE[v] && Shaff.ROLES.indexOf(PEOPLE[v]) > -1) t.role = PEOPLE[v];
    } else if (f === 'role') {
      // A new role clears a person who isn't in it.
      t.role = v;
      if (t.owner && v && PEOPLE[t.owner] !== v) { t.owner = ''; t.owner_id = null; }
    } else t[f] = v;
    queueT(t.id, patchFor(t, f));
  }

  function statusMatch(t, st) {
    if (!st) return true;
    if (st === 'Overdue') return isLate(t);
    if (st === 'Open') return !isDone(t);
    if (st === 'Due today') return !isDone(t) && t.due === 0;
    if (st === 'Shared this week') return isDone(t) && t.done >= -6;
    return t.status === st;
  }

  function tasksFiltered() {
    return scope().filter(function (t) {
      return (!state.fService || t.service === state.fService) &&
        (!state.fPerson || t.owner === state.fPerson) &&
        (!state.fRole || t.role === state.fRole) &&
        statusMatch(t, state.fStatus) &&
        (!state.fClient || t.client === state.fClient) &&
        (!state.fCad || t.cadence === state.fCad) &&
        (!state.q || ((t.title || '') + t.client + t.service + t.owner + t.role + (t.notes || '')).toLowerCase().indexOf(state.q.toLowerCase()) > -1);
    }).sort(function (a, b) {
      return (isDone(a) - isDone(b)) || (a.due - b.due);
    });
  }

  function tasksTable() {
    var f = tasksFiltered();
    return '<div class="tbl"><table><thead><tr><th>Task</th><th>Client</th><th>Service</th><th>Assigned to</th><th>Due</th><th>Status</th></tr></thead><tbody>' +
      (f.length ? f.map(function (t) {
        var can = canEditT(t);
        return '<tr><td><button class="lnk" data-act="topen" data-id="' + t.id + '">' + esc(t.title || 'Untitled task') + '<span class="ed">' + (can ? 'Edit' : 'View') + '</span>' + ccBadge(t) + '</button></td><td>' + esc(t.client) + '</td><td>' + esc(t.service) + '<div class="sub">' + esc(t.cadence) + '</div></td><td>' + assignedText(t) + '</td><td class="num">' + dueText(t) + '</td><td>' +
          (can ? '<select class="st" data-id="' + t.id + '" aria-label="Status of ' + esc(t.title) + '">' + STAT.map(function (x) {
            return '<option' + (x === t.status ? ' selected' : '') + '>' + x + '</option>';
          }).join('') + '</select>' : pill(t.status)) + '</td></tr>';
      }).join('') : '<tr><td colspan="6" class="empty">' + (scope().length ? 'No tasks match these filters.' : 'No tasks yet. Tap + New task to add one.') + '</td></tr>') +
      '</tbody></table></div>';
  }

  function topbar() {
    var on = state.fService || state.fPerson || state.fStatus || state.fClient || state.fCad || state.q;
    if (!state.from && !on) return '';
    return '<div class="acts" style="margin-bottom:12px">' + (state.from ? '<button class="btn ghost" data-act="goback">← Back to ' + (state.from === 'team' ? 'team' : 'overview') + '</button>' : '') +
      (on ? '<button class="btn ghost" data-act="clear">Clear filters</button><span class="sub" style="color:var(--mute-inv)">' + tasksFiltered().length + ' task' + (tasksFiltered().length === 1 ? '' : 's') + ' shown</span>' : '') + '</div>';
  }

  function ctop() {
    var on = state.cClient || state.cStatus || state.cFormat || state.cq;
    if (!state.from && !on) return '';
    return '<div class="acts" style="margin-bottom:12px">' + (state.from ? '<button class="btn ghost" data-act="goback">← Back to overview</button>' : '') + (on ? '<button class="btn ghost" data-act="clear">Clear filters</button>' : '') + '</div>';
  }

  function tasksView() {
    if (state.taskEdit !== null) {
      var te = findT(state.taskEdit);
      if (te) return taskEditor(te);
    }
    var mine = !assigner();

    function opts(arr, cur2, label) {
      return '<option value="">' + label + '</option>' + arr.map(function (x) {
        return '<option' + (x === cur2 ? ' selected' : '') + '>' + esc(x) + '</option>';
      }).join('');
    }

    return topbar() + '<div class="filters"><button class="btn" data-act="tnew">+ New task</button><input id="q" type="search" placeholder="Search task or client" value="' + esc(state.q) + '" aria-label="Search">' +
      '<select id="fService" aria-label="Service">' + opts(SERV, state.fService, 'All services') + '</select>' +
      (mine ? '' : '<select id="fRole" aria-label="Role">' + opts(Shaff.ROLES, state.fRole, 'All roles') + '</select><select id="fPerson" aria-label="Person">' + opts(Object.keys(PEOPLE), state.fPerson, 'Everyone') + '</select>') +
      '<select id="fClient" aria-label="Client">' + opts(clientList(), state.fClient, 'All clients') + '</select>' +
      '<select id="fCad" aria-label="Cadence">' + opts(CAD, state.fCad, 'Any cadence') + '</select>' +
      '<select id="fStatus" aria-label="Status">' + opts(['Overdue', 'Open', 'Due today', 'Shared this week'].concat(STAT), state.fStatus, 'Any status') + '</select></div><div id="tres">' + tasksTable() + '</div>';
  }

  function taskEditor(t) {
    var ed = canEditT(t);
    var dis = ed ? '' : ' disabled';

    function sel(field, arr) {
      return '<select data-tf="' + field + '"' + dis + '>' + arr.map(function (x) {
        return '<option' + (x === t[field] ? ' selected' : '') + '>' + esc(x) + '</option>';
      }).join('') + '</select>';
    }

    // Assigners pick a role and/or a person; everyone else sees who it is with.
    var can = assigner();
    var owners = can ? [''].concat(Object.keys(PEOPLE).filter(function (n) { return !t.role || PEOPLE[n] === t.role; })) : [t.owner];
    if (t.owner && owners.indexOf(t.owner) < 0) owners.push(t.owner);
    var roleSel = '<label>For role<select data-tf="role"' + (ed && can ? '' : ' disabled') + '><option value="">No role</option>' +
      Shaff.ROLES.concat(t.role && Shaff.ROLES.indexOf(t.role) < 0 ? [t.role] : []).map(function (r) {
        return '<option' + (r === t.role ? ' selected' : '') + '>' + esc(r) + '</option>';
      }).join('') + '</select></label>';
    // People without assign rights may pick up a task for their role.
    var claim = ed && !can && !t.owner_id && t.role && me && t.role === me.role_title;

    return '<div class="acts" style="margin-bottom:10px"><button class="btn ghost" data-act="tback">← All tasks</button><span id="sv" class="sv">Saved</span></div><div class="editor">' +
      (ed ? '' : '<div class="ro">This task is with ' + (t.owner ? esc(t.owner) : 'the ' + esc(t.role || 'team')) + '. You can view it; only they, whoever assigned it, the Founder or the Developer can edit it.</div>') +
      (claim ? '<div class="callout"><div><b>This task is for every ' + esc(t.role) + '.</b><div class="sub">Pick it up so the team knows you are on it.</div></div><button class="btn" data-act="tclaim">I\'ll take it</button></div>' : '') +
      '<label>Task<input class="ttl" data-tf="title" value="' + esc(t.title) + '" placeholder="e.g. Instagram feed designs x12"' + dis + '></label>' +
      '<div class="fields"><label>Client' + clientInput('tf', t.client, dis) + '</label><label>Service' + sel('service', SERV) + '</label>' + roleSel + '<label>Assigned to' + '<select data-tf="owner"' + (ed && can ? '' : ' disabled') + '>' + owners.map(function (x) {
        return '<option value="' + esc(x) + '"' + (x === t.owner ? ' selected' : '') + '>' + (x ? esc(x) : (t.role ? 'Anyone with this role' : 'Unassigned')) + '</option>';
      }).join('') + '</select></label>' +
      '<label>Due date<input type="date" data-tf="due" value="' + iso(t.due) + '"' + dis + '></label><label>Status' + sel('status', STAT) + '</label><label>Cadence' + sel('cadence', CAD) + '</label></div>' +
      '<label>Notes or brief<textarea data-tf="notes" style="min-height:160px" placeholder="Add the brief, links to review, or anything the team should know."' + dis + '>' + esc(t.notes || '') + '</textarea></label>' + commentsHTML(t) +
      // Only whoever created the task, the Founder or the Developer can delete it.
      (ed && (state.viewer === 'Owner' || (me && t.created_by === me.id)) ? '<div class="acts"><button class="btn ghost danger" data-act="tdel">' + (state.delArm ? 'Tap again to delete' : 'Delete task') + '</button></div>' : '') + '</div>';
  }

  async function memberAction(a, b) {
    if (a !== 'mreload') {
      var m = members.filter(function (x) { return x.id === b.dataset.mid; })[0];
      if (!m) return;
      var approve = a === 'mapprove';
      b.disabled = true;
      try {
        await Shaff.setMemberStatus(m.id, approve ? 'approved' : 'rejected');
        if (!approve) delete PEOPLE[m.full_name];
        toast(approve ? m.full_name + ' can now sign in.' : m.full_name + ' no longer has access.');
      } catch (e) {
        toast('Could not update ' + m.full_name + '. Try again.');
      }
    }
    await refreshMembers();
    render();
  }

  // Owner: new accounts waiting for approval, plus everyone who has an account.
  function membersPanel() {
    if (membersErr) return '<section class="panel members"><h2>Members</h2><p class="empty">' + esc(membersErr) + '</p><button class="btn ghost" data-act="mreload">Try again</button></section>';
    var pending = members.filter(function (m) { return m.status === 'pending'; });
    var others = members.filter(function (m) { return m.status !== 'pending'; });

    function card(m) {
      var when = new Date(m.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
      var tel = (m.phone || '').replace(/[^0-9+]/g, '');
      var wa = tel.replace(/^\+/, '');
      return '<div class="mem"><div class="mi"><div class="t">' + esc(m.full_name) + (m.is_owner ? ' <span class="tag st4">Owner</span>' : '') + '</div>' +
        (m.is_owner ? '<div class="sub">' + esc(m.role_title) + ' · ' + esc(m.email) + '</div>' :
          '<div class="sub">' + esc(m.email) + '</div><label class="mrole">Role <select data-mrole="' + esc(m.id) + '" aria-label="Role of ' + esc(m.full_name) + '">' +
          (Shaff.ROLES.indexOf(m.role_title) < 0 ? '<option selected>' + esc(m.role_title) + '</option>' : '') +
          Shaff.ROLES.map(function (r) { return '<option' + (r === m.role_title ? ' selected' : '') + '>' + esc(r) + '</option>'; }).join('') + '</select></label>') +
        (m.phone ? '<div class="sub"><a href="tel:' + esc(tel) + '">' + esc(m.phone) + '</a>' + (wa ? ' · <a href="https://wa.me/' + esc(wa) + '" target="_blank" rel="noopener">WhatsApp</a>' : '') + '</div>' : '') +
        (m.services && m.services.length ? '<div class="msvc">' + m.services.map(function (s) { return '<span class="tag st0">' + esc(s) + '</span>'; }).join('') + '</div>' : '') +
        '<div class="sub">Signed up ' + when + '</div></div>' +
        '<div class="ma">' + (m.is_owner ? '' :
          (m.status === 'pending'
            ? '<button class="btn" data-act="mapprove" data-mid="' + esc(m.id) + '">Approve</button><button class="btn ghost" data-act="mreject" data-mid="' + esc(m.id) + '">Reject</button>'
            : '<span class="tag ' + (m.status === 'approved' ? 'st3' : 'st0') + '">' + (m.status === 'approved' ? 'Approved' : 'Rejected') + '</span>' +
              '<button class="btn ghost" data-act="' + (m.status === 'approved' ? 'mreject' : 'mapprove') + '" data-mid="' + esc(m.id) + '">' + (m.status === 'approved' ? 'Remove access' : 'Approve') + '</button>')) + '</div></div>';
    }

    return addMemberForm() + '<section class="panel members"><h2>Waiting for approval' + (pending.length ? ' <span class="tag st1">' + pending.length + '</span>' : '') + '</h2>' +
      (pending.length ? pending.map(card).join('') : '<p class="empty">No new accounts waiting. People sign up from the sign-in page.</p>') + '</section>' +
      (others.length ? '<section class="panel members"><h2>All accounts</h2>' + others.map(card).join('') + '</section>' : '') + invitesPanel();
  }

  function teamView() {
    if (!Object.keys(PEOPLE).length) return membersPanel() + '<section class="panel"><h2>Team</h2><p class="empty">No approved team members yet. When people sign up, approve them above and they will appear here.</p></section>';
    return membersPanel() + '<div class="people">' + Object.keys(PEOPLE).map(function (p) {
      var l = tasks.filter(function (t) {
        return t.owner === p;
      });
      var q = stats(l);
      var open = l.filter(function (t) {
        return !isDone(t);
      }).sort(function (a, b) {
        return a.due - b.due;
      });

      function st(label, val, extra, style) {
        return '<button class="go stat" ' + nav('tasks', Object.assign({ fPerson: p }, extra)) + '><b class="num" style="' + (style || '') + '">' + val + '</b>' + label + '</button>';
      }

      return '<section class="panel pc"><h3><button class="go" ' + nav('tasks', { fPerson: p }) + '>' + esc(p) + '</button></h3><div class="sub">' + esc(PEOPLE[p]) + '</div><div class="stats">' +
        st('Open', q.open, { fStatus: 'Open' }) + st('Overdue', q.late, { fStatus: 'Overdue' }, q.late ? 'color:var(--bad)' : '') + st('Shared', q.done, { fStatus: 'Shared with client' }) + '<div><b class="num">' + (q.ontime === null ? '–' : q.ontime + '%') + '</b>On time</div></div>' +
        '<ul>' + (open.length ? open.map(function (t) {
          return '<li><button class="go" ' + nav('tasks', { open: t.id }) + '>' + esc(t.title || 'Untitled task') + ' <span class="sub">· ' + esc(t.client) + '</span></button><span class="num" style="white-space:nowrap">' + dueText(t) + '</span></li>';
        }).join('') : '<li class="sub">Nothing open</li>') + '</ul></section>';
    }).join('') + '</div>';
  }

  var ISTAT = ['Brainstorm', 'Under review', 'Revisions', 'Finalized', 'Moved to copywriting'];
  var CSTAT = ['To write', 'Writing', 'In review', 'Approved', 'Sent to client'];
  var FORMATS = ['Reel', 'Carousel', 'Static', 'Story'];
  var PLAT = ['Instagram', 'YouTube', 'Facebook', 'LinkedIn', 'Website', 'Meta Ads', 'Google Ads', 'SEO'];

  var TEMPLATE = {
    'Reel': 'HOOK (0-3s):\n\nSCENES:\n\nVOICEOVER / ON-SCREEN TEXT:\n\nCAPTION:\n\nHASHTAGS:\n\nCTA:',
    'Carousel': 'SLIDE 1 (cover):\n\nSLIDE 2:\n\nSLIDE 3:\n\nSLIDE 4:\n\nLAST SLIDE (CTA):\n\nCAPTION:\n\nHASHTAGS:',
    'Static': 'ON-IMAGE TEXT:\n\nCAPTION:\n\nHASHTAGS:\n\nCTA:',
    'Story': 'FRAME 1:\n\nFRAME 2:\n\nFRAME 3:\n\nSTICKER / POLL / LINK:\n\nCTA:'
  };

  function esc(x) {
    return String(x == null ? '' : x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function iso(o) {
    var d = new Date(now.getTime() + o * 864e5);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function fmtD(x) {
    if (!x) return 'No date set';
    var p = x.split('-');
    return new Date(+p[0], p[1] - 1, +p[2]).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  }

  function cpill(s) {
    var i = ISTAT.indexOf(s);
    if (i < 0) i = CSTAT.indexOf(s);
    return '<span class="tag st' + Math.max(i, 0) + '">' + esc(s) + '</span>';
  }

  var CKEY = 'shaff-content-v4';

  function loadC() {
    try {
      var r = localStorage.getItem(CKEY);
      if (r) {
        var a = JSON.parse(r);
        if (Array.isArray(a)) return a;
      }
    } catch (e) {}
    return [];
  }

  content = loadC();

  function saveC() {
    clearTimeout(window._sc);
    window._sc = setTimeout(saveCNow, 300);
  }

  function saveCNow() {
    try {
      localStorage.setItem(CKEY, JSON.stringify(content));
    } catch (e) {}
  }

  document.addEventListener('visibilitychange', function () {
    if (document.hidden) {
      if (hasPending()) flushT();
      saveCNow();
    } else if (me && !state.taskEdit && !hasPending() && !(document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName))) {
      // Back on the tab: pick up what teammates changed meanwhile.
      loadTasks().then(function () { render(); });
    }
  });

  window.addEventListener('pagehide', function () {
    if (hasPending()) flushT();
    saveCNow();
  });

  function cur() {
    for (var i = 0; i < content.length; i++) if (content[i].id === state.editId) return content[i];
    return null;
  }

  function byId(id) {
    for (var i = 0; i < content.length; i++) if (content[i].id === id) return content[i];
    return null;
  }

  function canEdit(c) {
    return true;
  }

  function setField(f, v) {
    var c = cur();
    if (!c || !canEdit(c)) return;
    c[f] = v;
    saveC();
    flashSaved();
  }

  function words(t) {
    var m = String(t || '').trim().match(/\S+/g);
    return m ? m.length : 0;
  }

  function ofKind(k) {
    return content.filter(function (c) {
      return c.kind === k;
    });
  }

  function copyOf(idea) {
    for (var i = 0; i < content.length; i++) if (content[i].ideaId === idea.id) return content[i];
    return null;
  }

  function contentPanel() {
    var ide = ofKind('ideation');
    var cp = ofKind('copy');
    var ready = ide.filter(function (c) {
      return c.status === 'Finalized';
    }).length;

    function leg(arr, list, div) {
      return '<div class="legend" style="margin:6px 0 10px">' + arr.map(function (x, i) {
        return '<button class="go" ' + nav('content', { cDiv: div, cStatus: x }) + '><i style="background:var(--s' + i + ')"></i>' + x + ' <b class="num">' + list.filter(function (c) {
          return c.status === x;
        }).length + '</b></button>';
      }).join('') + '</div>';
    }

    var up = cp.filter(function (c) {
      return c.status !== 'Sent to client' && c.date;
    }).sort(function (a, b) {
      return a.date < b.date ? -1 : 1;
    }).slice(0, 4);

    return '<section class="panel"><h2>Content pipeline</h2>' +
      (ready ? '<button class="nudge" ' + nav('content', { cDiv: 'ideation', cStatus: 'Finalized' }) + '><b>' + ready + '</b> finalized idea' + (ready === 1 ? '' : 's') + ' waiting to move to copywriting →</button>' : '') +
      '<div class="sub"><b>Ideation</b></div>' + leg(ISTAT, ide, 'ideation') + '<div class="sub"><b>Copywriting</b></div>' + leg(CSTAT, cp, 'copy') +
      (up.length ? up.map(function (c) {
        return '<button class="item" ' + nav('content', { cDiv: 'copy', edit: c.id }) + '><div><div class="t">' + esc(c.title || 'Untitled entry') + '</div><div class="sub">' + esc(c.client) + ' · ' + esc(c.format) + ' · ' + esc(c.author) + '</div></div><div style="text-align:right"><div class="num">' + fmtD(c.date) + '</div>' + cpill(c.status) + '</div></button>';
      }).join('') : '<p class="empty">No upcoming copy.</p>') + '</section>';
  }

  function contentCards() {
    var f = ofKind(state.cDiv).filter(function (x) {
      return (!state.cClient || x.client === state.cClient) &&
        (!state.cFormat || x.format === state.cFormat) &&
        (!state.cStatus || x.status === state.cStatus) &&
        (!state.cq || (x.title + x.body + x.client).toLowerCase().indexOf(state.cq.toLowerCase()) > -1);
    }).sort(function (a, b) {
      return (a.date || '9999') < (b.date || '9999') ? -1 : 1;
    });

    return '<div class="cards">' + (f.length ? f.map(function (x) {
      var past = x.date && x.date < iso(0) && x.status !== 'Sent to client' && x.status !== 'Approved' && x.status !== 'Moved to copywriting';
      var hint = x.kind === 'ideation' && x.status === 'Finalized' ? '<span class="tag st3" style="margin-left:6px">Ready for copywriting</span>' : '';
      return '<button class="card" data-act="open" data-id="' + x.id + '"><div class="top"><span class="sub"><b>' + esc(x.format) + '</b> · ' + esc(x.platform) + '</span>' + cpill(x.status) + '</div><h3>' + esc(x.title || 'Untitled entry') + '</h3><div class="sub">' + esc(x.client) + ' · ' + esc(x.author) + ' · <span class="num' + (past ? ' late' : '') + '">' + fmtD(x.date) + (past ? ' (date passed)' : '') + '</span>' + hint + '</div>' +
        (x.body ? '<p>' + esc(x.body.replace(/\s+/g, ' ').slice(0, 120)) + (x.body.length > 120 ? '…' : '') + '</p>' : '') + '</button>';
    }).join('') : '<p class="empty" style="color:var(--mute-inv)">Nothing here yet. Tap + New ' + (state.cDiv === 'ideation' ? 'idea' : 'copy') + ' to add one.</p>') + '</div>';
  }

  function contentView() {
    var c = cur();
    if (c) return editorView(c);
    var isI = state.cDiv === 'ideation';

    function opts(arr, cur2, label) {
      return '<option value="">' + label + '</option>' + arr.map(function (x) {
        return '<option' + (x === cur2 ? ' selected' : '') + '>' + esc(x) + '</option>';
      }).join('');
    }

    return ctop() + '<div class="seg" role="group" aria-label="Content division">' +
      '<button data-act="div" data-d="ideation" aria-pressed="' + isI + '">1 · Ideation <b>' + ofKind('ideation').length + '</b></button>' +
      '<span class="arrow" aria-hidden="true">→</span>' +
      '<button data-act="div" data-d="copy" aria-pressed="' + !isI + '">2 · Copywriting <b>' + ofKind('copy').length + '</b></button></div>' +
      '<p class="flow">' + (isI ? 'Collect and refine ideas for reels, carousels, statics and stories. Finalize an idea to send it to copywriting.' : 'Write the final copy for finalized ideas. Each format opens with its own template.') + '</p>' +
      '<div class="filters"><button class="btn" data-act="new">+ New ' + (isI ? 'idea' : 'copy') + '</button><input id="cq" type="search" placeholder="Search" value="' + esc(state.cq) + '" aria-label="Search content">' +
      '<select data-cf="cFormat" aria-label="Format">' + opts(FORMATS, state.cFormat, 'All formats') + '</select>' +
      '<select data-cf="cClient" aria-label="Client">' + opts(clientList(), state.cClient, 'All clients') + '</select>' +
      '<select data-cf="cStatus" aria-label="Status">' + opts(isI ? ISTAT : CSTAT, state.cStatus, 'Any status') + '</select></div><div id="cres">' + contentCards() + '</div>';
  }

  function editorView(c) {
    var isI = c.kind === 'ideation';

    function sel(field, arr) {
      return '<select data-ef="' + field + '">' + arr.map(function (x) {
        return '<option' + (x === c[field] ? ' selected' : '') + '>' + esc(x) + '</option>';
      }).join('') + '</select>';
    }

    var h = '<div class="acts" style="margin-bottom:10px"><button class="btn ghost" data-act="back">← All ' + (isI ? 'ideation' : 'copywriting') + '</button><span id="sv" class="sv">Saved</span></div><div class="editor">';

    if (isI && c.status === 'Finalized') h += '<div class="callout"><div><b>This idea is finalized.</b><div class="sub">Send it to copywriting to write the final copy.</div></div><button class="btn" data-act="tocopy">Move to copywriting →</button></div>';

    if (isI && c.status === 'Moved to copywriting') {
      var cp = copyOf(c);
      if (cp) h += '<div class="callout"><div><b>Moved to copywriting.</b><div class="sub">Written by ' + esc(cp.author) + ' · ' + esc(cp.status) + '</div></div><button class="btn" data-act="open" data-id="' + cp.id + '">Open copy →</button></div>';
    }

    if (!isI && c.ideaId) {
      var src = byId(c.ideaId);
      if (src) h += '<div class="callout"><div><b>Written from an ideation entry.</b><div class="sub">' + esc(src.title || 'Untitled entry') + '</div></div><button class="btn ghost" data-act="open" data-id="' + src.id + '">View ideation</button></div>';
    }

    h += '<label>Title<input class="ttl" data-ef="title" value="' + esc(c.title) + '" placeholder="' + (isI ? 'e.g. Diwali sale: 5 reel concepts' : 'e.g. Trainer spotlight reel script') + '"></label>' +
      '<div class="fields"><label>Client' + clientInput('ef', c.client, '') + '</label><label>Format' + sel('format', FORMATS) + '</label><label>Platform' + sel('platform', PLAT) + '</label>' +
      '<label>' + (isI ? 'Ideation by' : 'Copy by') + sel('author', authorList(c.author)) + '</label>' +
      '<label>' + (isI ? 'Target publish date' : 'Publish date') + '<input type="date" data-ef="date" value="' + esc(c.date) + '"></label>' +
      '<label>Status' + sel('status', isI ? ISTAT : CSTAT) + '</label></div>' +
      '<label>' + (isI ? 'Ideas, hooks and angles' : 'Final copy') + '<textarea data-ef="body" placeholder="' + (isI ? 'Write ideas, hooks, angles and notes here.' : 'Write the final copy here.') + '">' + esc(c.body) + '</textarea><span class="sub num" id="wc">' + words(c.body) + ' words</span></label>' +
      '<div class="links"><b style="font-size:13px">Reference links</b>' +
      (c.links.length ? c.links.map(function (u, i) {
        return '<div class="lk"><a href="' + esc(u) + '" target="_blank" rel="noopener noreferrer">' + esc(u) + '</a><button data-act="rmlink" data-i="' + i + '" aria-label="Remove link">Remove</button></div>';
      }).join('') : '<p class="empty">No links added.</p>') +
      '<div class="addl"><input id="newlink" placeholder="Paste a reference link" aria-label="Reference link"><button class="btn ghost" data-act="addlink">Add</button></div></div>' +
      '<div class="acts"><button class="btn ghost" data-act="copy">Copy text</button><button class="btn ghost danger" data-act="del">' + (state.delArm ? 'Tap again to delete' : 'Delete entry') + '</button></div></div>';

    return h;
  }

  function toCopy(idea, cx, cy) {
    var ex = copyOf(idea);
    if (ex) {
      state.cDiv = 'copy';
      state.editId = ex.id;
      render(true);
      return;
    }
    var cp = {
      id: Date.now(),
      kind: 'copy',
      title: idea.title,
      client: idea.client,
      format: idea.format,
      platform: idea.platform,
      author: idea.author,
      date: idea.date,
      status: CSTAT[0],
      body: TEMPLATE[idea.format] + (idea.body ? '\n\n--- Finalized ideas ---\n' + idea.body : ''),
      links: idea.links.slice(),
      ideaId: idea.id
    };
    idea.status = 'Moved to copywriting';
    content.unshift(cp);
    state.cDiv = 'copy';
    state.editId = cp.id;
    saveC();
    render(true);
    window.scrollTo(0, 0);
    toast('Moved to copywriting. Over to the writers!');
    burst(cx, cy);
  }

  function resetFilters() {
    state.fService = state.fPerson = state.fStatus = state.fClient = state.fCad = state.fRole = state.q = '';
    state.cClient = state.cStatus = state.cFormat = state.cq = '';
  }

  app.addEventListener('click', function (e) {
    var nv = e.target.closest('[data-nav]');
    if (nv) {
      var pr = nv.dataset.nav.split('|');
      var prev = state.tab;
      resetFilters();
      state.taskEdit = null;
      state.editId = null;
      state.delArm = false;
      (pr[1] || '').split('&').forEach(function (kv) {
        if (!kv) return;
        var i = kv.indexOf('=');
        var k = kv.slice(0, i);
        var v = decodeURIComponent(kv.slice(i + 1));
        if (k === 'open') state.taskEdit = +v;
        else if (k === 'edit') state.editId = +v;
        else state[k] = v;
      });
      state.tab = pr[0];
      state.from = (prev === 'overview' || prev === 'team') ? prev : null;
      render(true);
      window.scrollTo(0, 0);
      return;
    }

    var b = e.target.closest('[data-act]');
    if (!b) return;
    var a = b.dataset.act;
    if (a === 'mapprove' || a === 'mreject' || a === 'mreload') {
      memberAction(a, b);
      return;
    }
    if (a === 'irem') {
      if (b.dataset.arm !== '1') {
        b.dataset.arm = '1';
        b.textContent = 'Tap again to remove';
        return;
      }
      b.disabled = true;
      Shaff.removeInvite(b.dataset.email).then(refreshMembers).then(function () {
        render();
        toast('Email removed.');
      }).catch(function () {
        b.disabled = false;
        toast('Could not remove the email. Try again.');
      });
      return;
    }

    if (a === 'new') {
      var isI = state.cDiv === 'ideation';
      var c = {
        id: Date.now(),
        kind: state.cDiv,
        title: '',
        client: state.cClient || '',
        format: FORMATS[0],
        platform: 'Instagram',
        author: cname(),
        date: '',
        status: isI ? ISTAT[0] : CSTAT[0],
        body: isI ? '' : TEMPLATE[FORMATS[0]],
        links: [],
        ideaId: null
      };
      content.unshift(c);
      state.editId = c.id;
      saveC();
      render(true);
      window.scrollTo(0, 0);
    } else if (a === 'div') {
      state.cDiv = b.dataset.d;
      state.cStatus = '';
      render(true);
    } else if (a === 'tocopy') {
      var ci = cur();
      if (ci) {
        var rr = b.getBoundingClientRect();
        toCopy(ci, rr.left + rr.width / 2, rr.top + rr.height / 2);
      }
    } else if (a === 'open') {
      state.editId = +b.dataset.id;
      state.delArm = false;
      render(true);
      window.scrollTo(0, 0);
    } else if (a === 'back') {
      state.editId = null;
      state.delArm = false;
      render(true);
    } else if (a === 'copy') {
      var c2 = cur();
      if (c2) {
        var t = (c2.title ? c2.title + '\n\n' : '') + c2.body;
        try {
          navigator.clipboard.writeText(t).then(function () {
            b.textContent = 'Copied';
            toast('Copied to clipboard');
          }, function () {
            b.textContent = 'Copy not allowed here';
          });
        } catch (x) {
          b.textContent = 'Copy not allowed here';
        }
      }
    } else if (a === 'del') {
      if (!state.delArm) {
        state.delArm = true;
        render();
        return;
      }
      content = content.filter(function (x) {
        return x.id !== state.editId;
      });
      state.editId = null;
      state.delArm = false;
      saveC();
      render();
    } else if (a === 'addlink') {
      addLink();
    } else if (a === 'tnew') {
      if (b.disabled) return;
      b.disabled = true;
      Shaff.createTask({
        title: '',
        client: state.fClient || '',
        service: SERV[0],
        owner_id: assigner() ? (idByName[state.fPerson] || null) : me.id,
        assignee_role: assigner() ? (state.fRole || (state.fPerson && Shaff.ROLES.indexOf(PEOPLE[state.fPerson]) > -1 ? PEOPLE[state.fPerson] : null)) : (Shaff.ROLES.indexOf(me.role_title) > -1 ? me.role_title : null),
        status: 'To do',
        cadence: 'Weekly',
        due: iso(3)
      }).then(function (row) {
        var nt = fromRow(row);
        tasks.unshift(nt);
        state.taskEdit = nt.id;
        state.delArm = false;
        render(true);
        window.scrollTo(0, 0);
      }).catch(function () {
        b.disabled = false;
        toast('Could not add the task. Check your connection and try again.');
      });
    } else if (a === 'tclaim') {
      var ct2 = findT(state.taskEdit);
      if (!ct2) return;
      ct2.owner = me.full_name;
      ct2.owner_id = me.id;
      queueT(ct2.id, { owner_id: me.id });
      flushT();
      render();
      toast('It\'s yours. Good luck!');
    } else if (a === 'topen') {
      state.taskEdit = +b.dataset.id;
      state.delArm = false;
      render(true);
      window.scrollTo(0, 0);
    } else if (a === 'tback') {
      state.taskEdit = null;
      state.delArm = false;
      render(true);
    } else if (a === 'goback') {
      resetFilters();
      state.tab = state.from || 'overview';
      state.from = null;
      state.taskEdit = null;
      state.editId = null;
      render(true);
      window.scrollTo(0, 0);
    } else if (a === 'clear') {
      resetFilters();
      render();
    } else if (a === 'creply') {
      var rb = document.getElementById('rb' + b.dataset.id);
      if (rb) {
        rb.hidden = !rb.hidden;
        if (!rb.hidden) {
          var rt = rb.querySelector('textarea');
          if (rt) rt.focus();
        }
      }
    } else if (a === 'cpost') {
      var cta = document.getElementById(b.dataset.for);
      var txt = cta ? cta.value.trim() : '';
      var ct = findT(state.taskEdit);
      if (!txt || !ct || b.disabled) return;
      stopVoice();
      b.disabled = true;
      Shaff.addComment(ct.id, txt, b.dataset.parent ? +b.dataset.parent : null).then(function (row) {
        (ct.comments = ct.comments || []).push(fromComment(row));
        if (state.taskEdit === ct.id) render();
        toast('Comment posted');
      }).catch(function () {
        b.disabled = false;
        toast('Could not post the comment. Check your connection and try again.');
      });
    } else if (a === 'cdel') {
      if (b.dataset.arm !== '1') {
        b.dataset.arm = '1';
        b.textContent = 'Tap again to delete';
        return;
      }
      var dt = findT(state.taskEdit);
      var did = +b.dataset.id;
      if (dt) {
        b.disabled = true;
        Shaff.deleteComment(did).then(function () {
          dt.comments = (dt.comments || []).filter(function (c) {
            return c.id !== did && c.parent !== did;
          });
          render();
        }).catch(function () {
          b.disabled = false;
          toast('Could not delete the comment. Try again.');
        });
      }
    } else if (a === 'mic') {
      startVoice(b);
    } else if (a === 'tdel') {
      if (!state.delArm) {
        state.delArm = true;
        render();
        return;
      }
      var delId = state.taskEdit;
      b.disabled = true;
      delete pending[delId];
      Shaff.deleteTask(delId).then(function () {
        tasks = tasks.filter(function (x) {
          return x.id !== delId;
        });
        state.taskEdit = null;
        state.delArm = false;
        render(true);
        toast('Task deleted');
      }).catch(function () {
        b.disabled = false;
        toast('Could not delete the task. Try again.');
      });
    } else if (a === 'rmlink') {
      var c3 = cur();
      if (c3 && canEdit(c3)) {
        c3.links.splice(+b.dataset.i, 1);
        saveC();
        render();
      }
    }
  });

  function addLink() {
    var i = document.getElementById('newlink');
    var c = cur();
    if (!i || !c || !canEdit(c)) return;
    var v = i.value.trim();
    if (!v) return;
    if (!/^https?:\/\//i.test(v)) v = 'https://' + v;
    c.links.push(v);
    saveC();
    render();
    var n = document.getElementById('newlink');
    if (n) n.focus();
  }

  app.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && e.target.id === 'newlink') {
      e.preventDefault();
      addLink();
    }
  });

  // Owner changes a member's role from their card.
  app.addEventListener('change', async function (e) {
    var sel = e.target.closest('[data-mrole]');
    if (!sel) return;
    var m = members.filter(function (x) { return x.id === sel.dataset.mrole; })[0];
    if (!m) return;
    sel.disabled = true;
    try {
      await Shaff.setMemberRole(m.id, sel.value);
      toast(m.full_name + ' is now ' + sel.value + '.');
    } catch (err) {
      toast('Could not change the role. Try again.');
    }
    await refreshMembers();
    render();
  });

  app.addEventListener('change', function (e) {
    var el = e.target;

    if (el.classList.contains('st')) {
      var t = findT(+el.dataset.id);
      var rc = el.getBoundingClientRect();
      if (!t || !canEditT(t)) return;
      var was = t.status;
      t.status = el.value;
      t.done = isDone(t) ? 0 : null;
      queueT(t.id, patchFor(t, 'status'));
      render();
      toast(cheer(t.status, t.owner));
      if (isDone(t) && was !== t.status) burst(rc.left + rc.width / 2, rc.top + rc.height / 2);
      return;
    }

    if (el.dataset.cf) {
      state[el.dataset.cf] = el.value;
      render();
      return;
    }

    if (el.dataset.tf) {
      setTField(el.dataset.tf, el.value);
      // Role and person depend on each other: redraw so the lists match.
      if (el.dataset.tf === 'role' || el.dataset.tf === 'owner') {
        var sy = window.scrollY;
        render();
        window.scrollTo(0, sy);
        return;
      }
      if (el.dataset.tf === 'status') {
        var tt = findT(state.taskEdit);
        var r3 = el.getBoundingClientRect();
        toast(cheer(el.value, tt ? tt.owner : ''));
        if (el.value === STAT[4]) burst(r3.left + r3.width / 2, r3.top + r3.height / 2);
      }
      return;
    }

    if (el.dataset.ef) {
      setField(el.dataset.ef, el.value);
      if (el.dataset.ef === 'status') {
        var cc = cur();
        var r2 = el.getBoundingClientRect();
        toast(cheer(el.value, cc ? cc.author : ''));
        if (el.value === 'Sent to client' || el.value === 'Finalized') burst(r2.left + r2.width / 2, r2.top + r2.height / 2);
      }
      if (el.dataset.ef === 'format') {
        var c4 = cur();
        if (c4 && c4.kind === 'copy') {
          var isTpl = !c4.body.trim();
          for (var k in TEMPLATE) if (c4.body === TEMPLATE[k]) isTpl = true;
          if (isTpl) {
            c4.body = TEMPLATE[el.value];
            saveC();
            var ta = document.querySelector('textarea[data-ef=body]');
            if (ta) ta.value = c4.body;
            var w = document.getElementById('wc');
            if (w) w.textContent = words(c4.body) + ' words';
          }
        }
      }
      if (el.dataset.ef === 'status' || el.dataset.ef === 'format') {
        var c5 = cur();
        if (c5 && c5.kind === 'ideation' && el.dataset.ef === 'status' && el.value === 'Finalized') {
          render();
        }
      }
      return;
    }

    if (el.id && el.id.indexOf('f') === 0 && state.hasOwnProperty(el.id)) {
      state[el.id] = el.value;
      render();
    }
  });

  app.addEventListener('input', function (e) {
    var el = e.target;
    if (el.dataset.ef) {
      setField(el.dataset.ef, el.value);
      if (el.dataset.ef === 'body') {
        var w = document.getElementById('wc');
        if (w) w.textContent = words(el.value) + ' words';
      }
      return;
    }
    if (el.dataset.tf) {
      setTField(el.dataset.tf, el.value);
      return;
    }
    if (el.id === 'q' || el.id === 'cq') {
      state[el.id] = el.value;
      clearTimeout(window._sd);
      window._sd = setTimeout(function () {
        var box = document.getElementById(el.id === 'q' ? 'tres' : 'cres');
        if (box) box.innerHTML = el.id === 'q' ? tasksTable() : contentCards();
      }, 120);
    }
  });

  function cname() {
    return state.viewer === 'Owner' ? ownerName() : state.viewer;
  }

  function ago(ts) {
    var m = Math.round((Date.now() - ts) / 60000);
    if (m < 1) return 'just now';
    if (m < 60) return m + 'm ago';
    var h = Math.round(m / 60);
    if (h < 24) return h + 'h ago';
    var d = Math.round(h / 24);
    return d < 7 ? d + 'd ago' : new Date(ts).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  }

  function ccBadge(t) {
    var n = (t.comments || []).length;
    return n ? '<span class="cc" title="' + n + ' comment' + (n === 1 ? '' : 's') + '"><svg width="12" height="12" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4h18v13H8l-5 4z" fill="currentColor"/></svg>' + n + '</span>' : '';
  }

  var MICSVG = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>';

  function composer(id, ph, parent) {
    return '<div class="cbox"><textarea id="' + id + '" rows="2" placeholder="' + ph + '" aria-label="' + ph + '"></textarea><div class="live" id="lv' + id + '" aria-live="polite"></div><div class="cact"><button type="button" class="mic" data-act="mic" data-for="' + id + '" aria-label="Dictate with your voice" title="Dictate with your voice">' + MICSVG + '</button><button type="button" class="btn" data-act="cpost" data-for="' + id + '" data-parent="' + (parent || '') + '">' + (parent ? 'Reply' : 'Comment') + '</button></div></div>';
  }

  function commentsHTML(t) {
    var cm = t.comments || [];
    var tops = cm.filter(function (c) {
      return !c.parent;
    }).sort(function (a, b) {
      return a.ts - b.ts;
    });

    function one(c, isReply) {
      var can = (me && c.author_id === me.id) || state.viewer === 'Owner';
      return '<div class="cmt"><div class="av' + (c.author === ownerName() ? ' own' : '') + '" aria-hidden="true">' + esc(c.author.charAt(0)) + '</div><div class="cb"><div class="ch"><b>' + esc(c.author) + '</b><span class="sub">' + (c.author === ownerName() ? 'Owner' : esc(PEOPLE[c.author] || '')) + ' · ' + ago(c.ts) + '</span></div><div class="ct">' + esc(c.text) + '</div><div class="ca">' + (isReply ? '' : '<button type="button" class="go" data-act="creply" data-id="' + c.id + '">Reply</button>') + (can ? '<button type="button" class="go" data-act="cdel" data-id="' + c.id + '">Delete</button>' : '') + '</div></div></div>';
    }

    var list = tops.map(function (c) {
      var rs = cm.filter(function (r) {
        return r.parent === c.id;
      }).sort(function (a, b) {
        return a.ts - b.ts;
      });
      return '<div class="thread">' + one(c, false) + '<div class="replies">' + rs.map(function (r) {
        return one(r, true);
      }).join('') + '<div class="rb" id="rb' + c.id + '" hidden>' + composer('rt' + c.id, 'Write a reply', c.id) + '</div></div></div>';
    }).join('');

    return '<div class="cms"><h3>Comments <span class="sub">' + cm.length + '</span></h3>' + (list || '<p class="empty">No comments yet. Start the conversation.</p>') + composer('cmmain', 'Add a comment for the team', null) + '<p class="vhint sub">Tip: use the microphone key on your keyboard to dictate.</p></div>';
  }

  function recentPanel(L) {
    var arr = [];
    L.forEach(function (t) {
      (t.comments || []).forEach(function (c) {
        arr.push({ c: c, t: t });
      });
    });
    arr.sort(function (a, b) {
      return b.c.ts - a.c.ts;
    });
    arr = arr.slice(0, 4);
    if (!arr.length) return '';
    return '<section class="panel"><h2>Recent comments</h2>' + arr.map(function (x) {
      return '<button class="item" ' + nav('tasks', { open: x.t.id }) + '><div><div class="t">' + esc(x.c.author) + ' on ' + esc(x.t.title || 'Untitled task') + '</div><div class="sub">' + esc(x.c.text.length > 90 ? x.c.text.slice(0, 90) + '…' : x.c.text) + '</div></div><div class="sub" style="white-space:nowrap">' + ago(x.c.ts) + '</div></button>';
    }).join('') + '</section>';
  }

  var VD = null;
  var vTA = null;
  var vBtn = null;
  var vSR = null;

  function voiceReady() {
    document.body.classList.add('voice');
  }

  function micState(on) {
    document.querySelectorAll('.mic').forEach(function (m) {
      m.classList.toggle('rec', on && m === vBtn);
    });
    if (!on && vTA) {
      var lv = document.getElementById('lv' + vTA.id);
      if (lv) lv.textContent = '';
    }
  }

  function initVoice() {
    function fb() {
      if (window.SpeechRecognition || window.webkitSpeechRecognition) voiceReady();
    }
    try {
      if (window.claude && window.claude.use) {
        window.claude.use('dictation').then(function (d) {
          if (!d) {
            fb();
            return;
          }
          VD = d;
          voiceReady();
          d.onFinal(function (e) {
            if (!vTA) return;
            var tx = e.text;
            if (!vTA.value) tx = tx.replace(/^\s+/, '');
            vTA.value += tx;
            var lv = document.getElementById('lv' + vTA.id);
            if (lv) lv.textContent = '';
          });
          d.onPartial(function (e) {
            var lv = vTA && document.getElementById('lv' + vTA.id);
            if (lv) lv.textContent = e.text ? '… ' + e.text : '';
          });
          d.onState(function (e) {
            micState(e.state !== 'idle');
          });
        }).catch(fb);
      } else fb();
    } catch (e) {
      fb();
    }
  }

  function stopVoice() {
    try {
      if (VD && VD.active()) VD.stop();
      if (vSR) vSR.stop();
    } catch (e) {}
  }

  function startVoice(btn) {
    var ta = document.getElementById(btn.dataset.for);
    if (!ta) return;
    if (VD) {
      if (VD.active()) {
        VD.stop();
        return;
      }
      vTA = ta;
      vBtn = btn;
      VD.start().catch(function (err) {
        micState(false);
        toast(err && err.code === 'not_granted' ? 'Microphone access was declined. You can keep typing.' : err && err.code === 'dismissed' ? 'Voice input cancelled.' : 'Voice input is not available right now.');
      });
      return;
    }
    var SRc = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SRc) return;
    if (vSR) {
      vSR.stop();
      return;
    }
    vTA = ta;
    vBtn = btn;
    var r = new SRc();
    r.lang = 'en-IN';
    r.continuous = true;
    r.interimResults = true;
    vSR = r;
    r.onstart = function () {
      micState(true);
    };
    r.onresult = function (e) {
      var fin = '';
      var part = '';
      for (var i = e.resultIndex; i < e.results.length; i++) {
        var tx = e.results[i][0].transcript;
        if (e.results[i].isFinal) fin += tx;
        else part += tx;
      }
      if (fin) vTA.value += (vTA.value && !/\s$/.test(vTA.value) ? ' ' : '') + fin.trim();
      var lv = document.getElementById('lv' + vTA.id);
      if (lv) lv.textContent = part ? '… ' + part : '';
    };
    r.onerror = function (e) {
      toast(e.error === 'not-allowed' || e.error === 'service-not-allowed' ? 'Microphone access was blocked. You can keep typing.' : 'Voice input stopped.');
    };
    r.onend = function () {
      vSR = null;
      micState(false);
    };
    try {
      r.start();
    } catch (x) {
      vSR = null;
      toast('Voice input is not available right now.');
    }
  }

  initVoice();

  var RM = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  function cheer(st, who) {
    if (st === 'Shared with client' || st === 'Sent to client') return 'Shared with the client. Great work' + (who ? ', ' + who : '') + '!';
    if (st === 'Finalized') return 'Idea finalized. Ready for copywriting!';
    if (st === 'Revisions') return 'Back for revisions. Almost there.';
    if (st === 'To write') return 'Added to the writing queue.';
    if (st === 'Approved') return 'Approved. Ready to go to the client.';
    if (st === 'In progress' || st === 'Writing') return "Started. Let's go!";
    if (st === 'In review') return 'Sent for review. Nice one.';
    return 'Status updated.';
  }

  function toast(msg) {
    var t = document.createElement('div');
    t.className = 'toast';
    t.setAttribute('role', 'status');
    t.textContent = msg;
    document.body.appendChild(t);
    requestAnimationFrame(function () {
      t.classList.add('on');
    });
    setTimeout(function () {
      t.classList.remove('on');
      setTimeout(function () {
        t.remove();
      }, 300);
    }, 2400);
  }

  function burst(cx, cy) {
    if (RM) return;
    var cv = document.createElement('canvas');
    cv.width = innerWidth;
    cv.height = innerHeight;
    cv.style.cssText = 'position:fixed;left:0;top:0;pointer-events:none;z-index:60';
    document.body.appendChild(cv);
    var ctx = cv.getContext('2d');
    var cols = ['#aeff00', '#2641ff', '#ffffff', '#aeff00'];
    var ps = [];
    for (var i = 0; i < 70; i++) {
      var an = Math.random() * Math.PI * 2;
      var v = 3 + Math.random() * 7;
      ps.push({
        x: cx,
        y: cy,
        vx: Math.cos(an) * v,
        vy: Math.sin(an) * v - 4,
        s: 5 + Math.random() * 5,
        c: cols[i % 4],
        r: Math.random() * 6,
        vr: (Math.random() - 0.5) * 0.4
      });
    }
    var t0 = performance.now();
    (function f(t) {
      var k = (t - t0) / 1300;
      ctx.clearRect(0, 0, cv.width, cv.height);
      if (k >= 1) {
        cv.remove();
        return;
      }
      ps.forEach(function (p) {
        p.vy += 0.25;
        p.x += p.vx;
        p.y += p.vy;
        p.vx *= 0.99;
        p.r += p.vr;
        ctx.save();
        ctx.globalAlpha = 1 - k;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.r);
        ctx.fillStyle = p.c;
        ctx.fillRect(-p.s / 2, -p.s / 2, p.s, p.s * 0.6);
        ctx.restore();
      });
      requestAnimationFrame(f);
    })(t0);
  }

  function hero(L, s, mine) {
    var hr = now.getHours();
    var g = hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';
    var nm = mine ? state.viewer : ownerName();
    var lines = ['Small steps, shipped daily.', 'Make something people remember.', 'Clear status, calm team.', 'Ship it, then celebrate it.', 'Good work deserves a good finish.'];
    var line = lines[now.getDate() % lines.length];
    var today = L.filter(function (t) {
      return !isDone(t) && t.due === 0;
    }).length;
    var wk = L.filter(function (t) {
      return isDone(t) && t.done >= -6;
    }).length;
    var msg = !s.total ? (mine ? 'No tasks assigned to you yet.' : 'No tasks yet. Add the first one in the Tasks tab.') : mine ? (s.open ? 'You have <b>' + s.open + '</b> open task' + (s.open === 1 ? '' : 's') + (s.late ? ', <b>' + s.late + '</b> overdue' : '') + '.' : 'You are all caught up. Enjoy it.') : (s.late ? '<b>' + s.late + '</b> overdue and <b>' + s.ready + '</b> ready to share with clients.' : 'Everything is on schedule. <b>' + s.ready + '</b> ready to share.');
    return '<section class="hero"><h2>' + g + ', <span>' + esc(nm) + '</span></h2><p>' + msg + ' ' + line + '</p><div class="chips"><button class="chip c-lime" ' + nav('tasks', { fStatus: 'Shared this week' }) + '>' + wk + ' shared this week</button><button class="chip c-blue" ' + nav('tasks', { fStatus: 'Due today' }) + '>' + today + ' due today</button>' + (s.late ? '<button class="chip c-red" ' + nav('tasks', { fStatus: 'Overdue' }) + '>' + s.late + ' overdue</button>' : '') + '</div></section>';
  }

  function enter() {
    app.querySelectorAll('.hero,.tile,.panel,.card,.editor,.tbl,.filters').forEach(function (el, i) {
      el.classList.add('rise');
      el.style.animationDelay = Math.min(i * 45, 450) + 'ms';
    });
    app.querySelectorAll('[data-to]').forEach(function (el) {
      var to = +el.dataset.to;
      var suf = el.dataset.suf || '';
      var t0 = performance.now();
      (function f(t) {
        var k = Math.min(1, (t - t0) / 700);
        var e = 1 - Math.pow(1 - k, 3);
        el.textContent = Math.round(to * e) + suf;
        if (k < 1) requestAnimationFrame(f);
      })(t0);
    });
    app.classList.add('enter');
    setTimeout(function () {
      app.classList.remove('enter');
    }, 1500);
  }

  function render(anim) {
    tabs();
    app.innerHTML = state.tab === 'overview' ? overview() : state.tab === 'tasks' ? tasksView() : state.tab === 'content' ? contentView() : teamView();
    if (tasksErr) app.insertAdjacentHTML('afterbegin', '<p class="note" role="alert" style="margin-bottom:14px;color:var(--bad)">' + esc(tasksErr) + '</p>');
    app.insertAdjacentHTML('beforeend', '<p class="note" style="margin-top:14px">Tasks and comments are shared with your team. Content is still saved in this browser only.</p>');
    if (anim && !RM) enter();
    updateBell();
  }

  // Approved members from Supabase join the people you can assign work to.
  function addMembers(list) {
    members = list;
    list.forEach(function (m) {
      if (m.status === 'approved' && !m.is_owner) PEOPLE[m.full_name] = m.role_title;
    });
    buildNames();
  }

  async function refreshMembers() {
    try {
      var res = await Promise.all([Shaff.listMembers(), Shaff.listInvites()]);
      addMembers(res[0]);
      invites = res[1];
      membersErr = '';
    } catch (e) {
      membersErr = 'Could not load members. Check your connection and try again.';
    }
  }

  // Owner: add a member's work email so they can sign up and get straight in.
  function addMemberForm() {
    return '<section class="panel members"><h2>Add a team member</h2>' +
      '<p class="sub" style="margin:-4px 0 12px">Enter their work email. They then tap "Create account" on the sign-in page with that email and choose their own password. They get in straight away, no approval needed.</p>' +
      '<form class="addm" id="addm" novalidate>' +
      '<div class="fields">' +
      '<label for="am-email">Work email<input id="am-email" type="email" autocomplete="off" required placeholder="name@shaffedits.com"></label>' +
      '<label for="am-name">Full name<input id="am-name" autocomplete="off" required maxlength="80" placeholder="e.g. Priya Raman"></label>' +
      '<label for="am-role">Role<select id="am-role" required><option value="">Choose a role</option>' + Shaff.ROLES.map(function (r) { return '<option>' + esc(r) + '</option>'; }).join('') + '</select></label>' +
      '<label for="am-phone">Phone / WhatsApp (optional)<input id="am-phone" type="tel" autocomplete="off" maxlength="30" placeholder="+91 98765 43210"></label>' +
      '</div>' +
      '<fieldset><legend>Services they work on (optional)</legend><div class="svcs">' + Shaff.SERVICES.map(function (s) { return '<label><input type="checkbox" class="am-svc" value="' + esc(s) + '">' + esc(s) + '</label>'; }).join('') + '</div></fieldset>' +
      '<p class="err" id="am-err" role="alert"></p>' +
      '<div class="acts"><button class="btn" type="submit">Add member</button></div>' +
      '</form></section>';
  }

  function invitesPanel() {
    if (!invites.length) return '';
    var byEmail = {};
    members.forEach(function (m) { byEmail[m.email] = m; });
    return '<section class="panel members"><h2>Added work emails <span class="tag st0">' + invites.length + '</span></h2>' + invites.map(function (v) {
      var m = byEmail[v.email];
      return '<div class="mem"><div class="mi"><div class="t">' + esc(v.full_name) + '</div>' +
        '<div class="sub">' + esc(v.role_title) + ' · ' + esc(v.email) + '</div>' +
        (v.services && v.services.length ? '<div class="msvc">' + v.services.map(function (s) { return '<span class="tag st0">' + esc(s) + '</span>'; }).join('') + '</div>' : '') +
        '</div><div class="ma">' + (m ? '<span class="tag st3">Signed up</span>' : '<span class="tag st1">Not signed up yet</span>') +
        '<button class="btn ghost" data-act="irem" data-email="' + esc(v.email) + '" aria-label="Remove ' + esc(v.email) + ' from added emails">Remove</button></div></div>';
    }).join('') +
      '<p class="sub" style="margin-top:8px">Removing an email stops new sign-ups with it. To block someone who already signed up, use Remove access under All accounts.</p></section>';
  }

  async function submitAddMember(form) {
    var err = form.querySelector('#am-err');
    var f = {
      email: form.querySelector('#am-email'),
      name: form.querySelector('#am-name'),
      role: form.querySelector('#am-role'),
      phone: form.querySelector('#am-phone')
    };
    Object.keys(f).forEach(function (k) { f[k].removeAttribute('aria-invalid'); });
    var email = f.email.value.trim().toLowerCase();
    var name = f.name.value.trim();
    var bad = null;
    var msg = '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { bad = f.email; msg = 'Enter a valid work email.'; }
    else if (members.some(function (m) { return m.email === email && m.is_owner; })) { bad = f.email; msg = 'That is an owner email.'; }
    else if (invites.some(function (v) { return v.email === email; })) { bad = f.email; msg = 'This email is already added.'; }
    else if (!name) { bad = f.name; msg = 'Enter their full name.'; }
    else if (!f.role.value) { bad = f.role; msg = 'Choose their role.'; }
    if (bad) {
      bad.setAttribute('aria-invalid', 'true');
      err.textContent = msg;
      bad.focus();
      return;
    }
    var btn = form.querySelector('button[type=submit]');
    btn.disabled = true;
    err.textContent = '';
    try {
      await Shaff.addInvite({
        email: email,
        full_name: name,
        role_title: f.role.value,
        phone: f.phone.value.trim(),
        services: Array.prototype.slice.call(form.querySelectorAll('.am-svc:checked')).map(function (c) { return c.value; })
      });
      await refreshMembers();
      render();
      var signed = members.some(function (m) { return m.email === email; });
      toast(signed ? name + ' already had an account and is now approved.' : name + ' can now create an account with ' + email + '.');
    } catch (e) {
      btn.disabled = false;
      err.textContent = e && e.code === '23505' ? 'This email is already added.' : 'Could not add this member. Check the details and try again.';
    }
  }

  app.addEventListener('submit', function (e) {
    if (e.target.id === 'addm') {
      e.preventDefault();
      submitAddMember(e.target);
    }
  });

  // Reminders: overdue, due today and coming up, for the tasks you can see.
  // A bell in the header lists them; once a day you also get a pop-up and, if
  // you allow it, a notification on your computer or phone (while the tracker is open).
  var SOON_DAYS = 3;
  var remOpen = false;

  function remGroups() {
    var open = scope().filter(function (t) { return !isDone(t); });
    function byDue(a, b) { return a.due - b.due; }
    return {
      late: open.filter(function (t) { return t.due < 0; }).sort(byDue),
      today: open.filter(function (t) { return t.due === 0; }),
      soon: open.filter(function (t) { return t.due > 0 && t.due <= SOON_DAYS; }).sort(byDue)
    };
  }

  function remSummary(g) {
    var parts = [];
    if (g.late.length) parts.push(g.late.length + ' overdue');
    if (g.today.length) parts.push(g.today.length + ' due today');
    if (g.soon.length) parts.push(g.soon.length + ' coming up');
    return parts.join(', ');
  }

  function remPanel() {
    var g = remGroups();
    var owner = state.viewer === 'Owner';
    function group(title, cls, list, empty) {
      return '<div class="rg ' + cls + '"><h3>' + title + ' <span class="num">' + list.length + '</span></h3>' +
        (list.length ? list.slice(0, 12).map(function (t) {
          return '<button class="ri" data-ropen="' + t.id + '"><span class="rt">' + esc(t.title || 'Untitled task') + '</span>' +
            '<span class="sub">' + esc(t.client || 'No client') + (owner && t.owner ? ' · ' + esc(t.owner) : '') + ' · ' + dueText(t) + '</span></button>';
        }).join('') + (list.length > 12 ? '<p class="sub">and ' + (list.length - 12) + ' more</p>' : '') : '<p class="sub">' + empty + '</p>') + '</div>';
    }
    var perm = 'Notification' in window ? Notification.permission : 'unsupported';
    var alerts = perm === 'granted' ? '<p class="sub ron">Alerts are on for this device.</p>'
      : perm === 'default' ? '<button class="btn" data-ralerts>Turn on alerts on this device</button>'
      : perm === 'denied' ? '<p class="sub">Alerts are blocked. Allow notifications for this site in your browser settings.</p>' : '';
    return '<div class="rh"><h2>Reminders</h2><button class="rx" data-rclose aria-label="Close reminders">×</button></div>' +
      (owner ? '<p class="sub" style="margin:-4px 0 6px">Everyone\'s open tasks.</p>' : '') +
      group('Overdue', 'late', g.late, 'Nothing overdue. Nice.') +
      group('Due today', 'today', g.today, 'Nothing due today.') +
      group('Coming up (next ' + SOON_DAYS + ' days)', 'soon', g.soon, 'Nothing in the next ' + SOON_DAYS + ' days.') +
      '<div class="rf">' + alerts + '</div>';
  }

  function updateBell() {
    var bell = document.getElementById('bell');
    if (!bell) return;
    var g = remGroups();
    var n = g.late.length + g.today.length;
    var b = bell.querySelector('.bdg');
    b.textContent = n > 99 ? '99+' : n;
    b.hidden = !n;
    bell.classList.toggle('bad', g.late.length > 0);
    bell.setAttribute('aria-label', 'Reminders' + (remSummary(g) ? ': ' + remSummary(g) : ''));
    if (remOpen) document.getElementById('rem').innerHTML = remPanel();
  }

  function setRem(open) {
    remOpen = open;
    var p = document.getElementById('rem');
    var bell = document.getElementById('bell');
    if (!p || !bell) return;
    p.hidden = !open;
    bell.setAttribute('aria-expanded', open);
    if (open) p.innerHTML = remPanel();
  }

  function remKey() {
    return 'shaff-remind-' + (me ? me.id : '') + '-' + iso(0);
  }

  function notify(g) {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    var first = g.late[0] || g.today[0] || g.soon[0];
    try {
      var n = new Notification('Shaff Edits: ' + remSummary(g), {
        body: first ? (g.late[0] ? 'Overdue: ' : g.today[0] ? 'Due today: ' : 'Coming up: ') + (first.title || 'Untitled task') : '',
        tag: 'shaff-remind'
      });
      n.onclick = function () { window.focus(); setRem(true); n.close(); };
    } catch (e) {}
  }

  // Once a day per person: pop-up in the app and a device notification.
  function remindDaily() {
    var g = remGroups();
    var sum = remSummary(g);
    if (!sum) return;
    try {
      if (localStorage.getItem(remKey())) return;
      localStorage.setItem(remKey(), '1');
    } catch (e) {}
    toast((state.viewer === 'Owner' ? 'Team reminders: ' : 'Reminder: you have ') + sum + '. Tap the bell to see them.');
    notify(g);
  }

  function bindReminders() {
    var head = document.querySelector('header');
    if (!document.getElementById('rem')) {
      var p = document.createElement('div');
      p.id = 'rem';
      p.className = 'rem';
      p.hidden = true;
      p.setAttribute('role', 'dialog');
      p.setAttribute('aria-label', 'Reminders');
      head.appendChild(p);
      p.addEventListener('click', async function (e) {
        var o = e.target.closest('[data-ropen]');
        if (o) {
          resetFilters();
          state.tab = 'tasks';
          state.taskEdit = +o.dataset.ropen;
          state.editId = null;
          state.delArm = false;
          state.from = null;
          setRem(false);
          render(true);
          window.scrollTo(0, 0);
          return;
        }
        if (e.target.closest('[data-rclose]')) { setRem(false); document.getElementById('bell').focus(); return; }
        if (e.target.closest('[data-ralerts]')) {
          var r = await Notification.requestPermission();
          if (r === 'granted') { toast('Alerts are on. You will get a daily reminder here.'); notify(remGroups()); }
          p.innerHTML = remPanel();
        }
      });
    }
    document.getElementById('bell').onclick = function (e) { e.stopPropagation(); setRem(!remOpen); };
    document.addEventListener('click', function (e) {
      if (remOpen && !e.target.closest('#rem') && !e.target.closest('#bell')) setRem(false);
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && remOpen) { setRem(false); document.getElementById('bell').focus(); }
    });
    // Past midnight "today" changes: reload so dates and reminders are right.
    setInterval(function () {
      if (new Date().toDateString() !== now.toDateString() && !hasPending() && !document.hidden) location.reload();
    }, 10 * 60 * 1000);
  }

  var BELL = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>';

  // Sign-in comes from Supabase (see js/supa.js). The profile's `viewer` is
  // 'Owner' for the owner or the person's full name, as the rest of the app expects.
  async function startApp(p) {
    me = p;
    // Founder and Developer get the full view (approvals, everyone's tasks).
    state.viewer = Shaff.isFull(p) ? 'Owner' : p.full_name;
    state.tab = 'overview';
    if (Shaff.isFull(p)) await refreshMembers();
    else {
      try { directory = await Shaff.teamDirectory(); } catch (e) { directory = []; }
      // Assigners can give work to anyone; others only see names.
      if (Shaff.canAssign(p)) directory.forEach(function (d) { PEOPLE[d.full_name] = d.role_title; });
      PEOPLE[p.full_name] = PEOPLE[p.full_name] || p.role_title;
    }
    await loadTasks();
    document.getElementById('whobox').innerHTML = '<button class="bell" id="bell" type="button" aria-expanded="false" aria-haspopup="dialog" aria-label="Reminders">' + BELL + '<span class="bdg" hidden></span></button><span>Signed in as <b>' + esc(p.full_name) + '</b> · ' + esc(p.role_title) + '</span><button class="btn ghost" id="so" type="button">Sign out</button>';
    document.getElementById('so').onclick = async function () {
      this.disabled = true;
      stopVoice();
      try {
        await Shaff.sb.auth.signOut();
      } catch (e) {}
      location.replace(p.is_owner ? 'owner.html' : 'login.html');
    };
    document.body.style.visibility = '';
    bindReminders();
    render(true);
    setTimeout(remindDaily, 1200);
  }

  function toLogin() {
    document.body.style.visibility = 'hidden';
    location.replace('login.html');
  }

  // Signed out in another tab, or the session could not be refreshed.
  Shaff.sb.auth.onAuthStateChange(function (event) {
    if (event === 'SIGNED_OUT') toLogin();
  });

  document.body.style.visibility = 'hidden';
  Shaff.currentProfile().then(function (p) {
    if (p && p.status === 'approved') startApp(p);
    else Shaff.sb.auth.signOut().finally(toLogin);
  }).catch(toLogin);
})();
