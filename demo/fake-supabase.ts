// Demo mode only (npm run demo): stands in for @supabase/supabase-js with sample
// team and tasks kept in memory. Sign in with a role as the email,
// e.g. content-manager@demo or founder@demo, any password. Nothing is saved; reload to reset.
/* eslint-disable @typescript-eslint/no-explicit-any */

const day = (n: number) => { const x = new Date(); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10) }
const P = (role: string, extra: any = {}) => {
  const id = role.toLowerCase().replace(/\s+/g, '-')
  return { id, email: id + '@demo', full_name: role, role_title: role, phone: '', services: [], status: 'approved', is_owner: false, viewer: role, created_at: '2026-12-02T10:00:00Z', ...extra }
}
// One sample account per role, named after the role. Real people sign up once the app is live.
const people: any[] = [
  P('Founder', { is_owner: true, viewer: 'Owner' }),
  P('Developer'),
  P('Content Manager'),
  P('Video Editor'),
  P('Graphic Designer'),
  P('Meta Ads Manager'),
  P('Social Media Intern'),
]
let nextId = 100
const T = (title: string, client: string, service: string, owner: string | null, role: string | null, by: string, status: string, due: number) =>
  ({ id: nextId++, title, client, service, owner_id: owner, assignee_role: role, created_by: by, status, cadence: 'Weekly', due: day(due), done_on: null, notes: '', created_at: '2026-12-01T10:00:00Z' })
const tasks: any[] = [
  T('Festive carousel designs x6', 'Sample client A', 'Design', null, 'Graphic Designer', 'content-manager', 'To do', 0),
  T('Menu poster', 'Sample client B', 'Design', 'graphic-designer', 'Graphic Designer', 'founder', 'In progress', -1),
  T('Brand reel edit, 30s', 'Sample client B', 'Video', 'video-editor', 'Video Editor', 'founder', 'In progress', -2),
  T('Weekly Instagram captions', 'Sample client C', 'Content', null, 'Social Media Intern', 'content-manager', 'To do', 1),
  T('Lead ad campaign setup', 'Sample client C', 'Meta Ads', 'meta-ads-manager', 'Meta Ads Manager', 'founder', 'In progress', 0),
  T('Website homepage build', 'Sample client A', 'Website', 'developer', 'Developer', 'founder', 'In progress', 3),
  T('Monthly content calendar', 'Sample client A', 'Content', 'content-manager', 'Content Manager', 'founder', 'In review', 1),
]
const comments: any[] = []
const invites: any[] = []
// Sample sign-ins: today and the last few days.
const at = (dayOff: number, h: number, m: number) => { const d = new Date(); d.setDate(d.getDate() + dayOff); d.setHours(h, m, 0, 0); return d.toISOString() }
const S = (uid: string, d: number, h1: number, m1: number, h2: number | null, m2: number, ended: boolean, device: string) =>
  ({ id: nextId++, user_id: uid, started_at: at(d, h1, m1), last_seen_at: h2 === null ? new Date().toISOString() : at(d, h2, m2), ended_at: ended && h2 !== null ? at(d, h2, m2) : null, device })
const sessions: any[] = [
  S('graphic-designer', 0, 9, 4, null, 0, false, 'Windows · Chrome'),
  S('video-editor', 0, 9, 32, 12, 48, true, 'Mac · Safari'),
  S('content-manager', 0, 10, 15, 11, 2, false, 'Android phone · Chrome'),
  S('meta-ads-manager', -1, 9, 50, 18, 5, true, 'Windows · Edge'),
  S('social-media-intern', -1, 11, 0, 15, 40, true, 'iPhone · Safari'),
  S('graphic-designer', -2, 9, 10, 17, 55, true, 'Windows · Chrome'),
]

const KEY = 'shaff-demo-user'
const meId = () => sessionStorage.getItem(KEY)
const me = () => people.find((p) => p.id === meId()) || null
const full = (p: any) => p && (p.is_owner || p.role_title === 'Founder' || p.role_title === 'Developer')
const sees = (t: any) => { const p = me(); if (!p) return false; return full(p) || t.owner_id === p.id || t.created_by === p.id || (t.assignee_role && t.assignee_role === p.role_title) }
const listeners: Array<(ev: string, s: any) => void> = []
const session = () => (me() ? { user: { id: me().id, email: me().email } } : null)

function table(name: string): any[] {
  if (name === 'profiles') return full(me()) ? people : people.filter((p) => p.id === meId())
  if (name === 'tasks') return tasks.filter(sees)
  if (name === 'task_comments') { const ids = new Set(tasks.filter(sees).map((t) => t.id)); return comments.filter((c) => ids.has(c.task_id)) }
  if (name === 'member_invites') return full(me()) ? invites : []
  if (name === 'member_sessions') return full(me()) ? sessions : sessions.filter((x) => x.user_id === meId())
  return []
}
const store = (name: string) => (name === 'profiles' ? people : name === 'tasks' ? tasks : name === 'task_comments' ? comments : invites)

function from(name: string) {
  let op = 'select'
  let patch: any = null
  let one = false
  const filt: Array<[string, any]> = []
  const q: any = {
    select: () => q, order: () => q, limit: () => q, gte: () => q,
    eq: (k: string, v: any) => { filt.push([k, v]); return q },
    maybeSingle: () => { one = true; return q }, single: () => { one = true; return q },
    insert: (r: any) => { op = 'insert'; patch = r; return q },
    update: (p: any) => { op = 'update'; patch = p; return q },
    delete: () => { op = 'delete'; return q },
    then: (res: any, rej: any) => {
      let data: any
      if (op === 'insert') {
        const p = me()
        data = name === 'task_comments'
          ? { id: nextId++, author_id: p.id, author_name: p.full_name, created_at: new Date().toISOString(), ...patch }
          : name === 'member_invites' ? { created_at: new Date().toISOString(), ...patch }
            : { id: nextId++, created_by: p.id, created_at: new Date().toISOString(), done_on: null, notes: '', ...patch }
        store(name).unshift(data)
      } else {
        const rows = table(name).filter((x) => filt.every(([k, v]) => x[k] === v))
        if (op === 'update') rows.forEach((x) => Object.assign(x, patch))
        if (op === 'delete') { const s = store(name); rows.forEach((x) => s.splice(s.indexOf(x), 1)) }
        data = one ? rows[0] || null : rows
      }
      return Promise.resolve({ data, error: null }).then(res, rej)
    },
  }
  return q
}

export function createClient() {
  return {
    from,
    rpc: async (fn: string, args: any = {}) => {
      const p = me()
      if (fn === 'session_start' && p) { const r = { id: nextId++, user_id: p.id, started_at: new Date().toISOString(), last_seen_at: new Date().toISOString(), ended_at: null, device: args.p_device || '' }; sessions.unshift(r); return { data: r.id, error: null } }
      if (fn === 'session_ping' || fn === 'session_end') {
        const r = sessions.find((x) => x.id === args.p_id)
        if (r) { r.last_seen_at = new Date().toISOString(); if (fn === 'session_end') r.ended_at = r.last_seen_at }
        return { data: null, error: null }
      }
      return {
      data: fn === 'team_directory' && me() ? people.filter((p) => p.status === 'approved' && !p.is_owner).map((p) => ({ id: p.id, full_name: p.full_name, role_title: p.role_title })) : [],
      error: null,
      }
    },
    auth: {
      getSession: async () => ({ data: { session: session() } }),
      onAuthStateChange: (cb: any) => { listeners.push(cb); return { data: { subscription: { unsubscribe() {} } } } },
      signInWithPassword: async ({ email }: any) => {
        const p = people.find((x) => x.email === String(email).toLowerCase() || x.id === String(email).split('@')[0].toLowerCase())
        if (!p) return { error: { status: 400, message: 'Invalid login credentials' } }
        sessionStorage.setItem(KEY, p.id)
        return { data: { session: session() }, error: null }
      },
      signOut: async () => { sessionStorage.removeItem(KEY); return { error: null } },
      signUp: async () => ({ data: { user: { identities: [{}] }, session: null }, error: null }),
      signInWithOAuth: async () => ({ error: { message: 'Google sign-in is not enabled in demo mode' } }),
      resetPasswordForEmail: async () => ({ error: null }),
      updateUser: async () => ({ error: null }),
    },
  }
}
