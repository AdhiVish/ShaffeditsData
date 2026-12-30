// Demo mode only (npm run demo): stands in for @supabase/supabase-js with sample
// team and tasks kept in memory. Sign in with a role's short name as the email,
// e.g. founder@demo, web-developer@demo, coordinator@demo, video-editor@demo, any password. Nothing is saved; reload to reset.
/* eslint-disable @typescript-eslint/no-explicit-any */

const day = (n: number) => { const x = new Date(); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10) }
const P = (id: string, role: string, extra: any = {}) => {
  return { id, email: id + '@demo', full_name: role, role_title: role, phone: '', services: [], status: 'approved', is_owner: false, viewer: role, created_at: '2026-12-02T10:00:00Z', ...extra }
}
// One sample account per role, named after the role. Real people sign up once the app is live.
const people: any[] = [
  // The Founder signs in as founder@demo and is hi@shaffedits.com, the only account with Client calendars.
  P('founder', 'Founder & Creative Director', { is_owner: true, viewer: 'Owner', email: 'hi@shaffedits.com' }),
  P('web-developer', 'Web Developer & Search Marketing Specialist'),
  P('coordinator', 'Content & Social Media Coordinator'),
  P('video-editor', 'Video Editor'),
  P('graphic-designer', 'Graphic Designer'),
  P('paid-social-intern', 'Web Developer & Paid Social Intern'),
  P('content-intern', 'Content & Social Media Intern'),
]
let nextId = 100
const T = (title: string, client: string, service: string, owner: string | null, role: string | null, by: string, status: string, due: number) =>
  ({ id: nextId++, title, client, service, owner_id: owner, assignee_role: role, created_by: by, status, cadence: 'Weekly', due: day(due), done_on: null, notes: '', created_at: '2026-12-01T10:00:00Z', due_time: ['17:00:00', '11:30:00', null, '15:00:00'][nextId % 4], reminder_minutes: 30 })
const tasks: any[] = [
  T('Festive carousel designs x6', 'Sample client A', 'Design', null, 'Graphic Designer', 'coordinator', 'To do', 0),
  T('Menu poster', 'Sample client B', 'Design', 'graphic-designer', 'Graphic Designer', 'founder', 'In progress', -1),
  T('Brand reel edit, 30s', 'Sample client B', 'Video', 'video-editor', 'Video Editor', 'founder', 'In progress', -2),
  T('Weekly Instagram captions', 'Sample client C', 'Content', null, 'Content & Social Media Intern', 'coordinator', 'To do', 1),
  T('Lead ad campaign setup', 'Sample client C', 'Meta Ads', 'paid-social-intern', 'Web Developer & Paid Social Intern', 'founder', 'In progress', 0),
  T('Website homepage build', 'Sample client A', 'Website', 'web-developer', 'Web Developer & Search Marketing Specialist', 'founder', 'In progress', 3),
  T('Monthly content calendar', 'Sample client A', 'Content', 'coordinator', 'Content & Social Media Coordinator', 'founder', 'In review', 1),
]

// Demo history: finished work over the last 100 days, so Overview charts have something to draw.
{
  const svc = ['Design', 'Video', 'Content', 'Meta Ads', 'Website']
  const who = ['graphic-designer', 'video-editor', 'coordinator', 'paid-social-intern', 'web-developer']
  const cl = ['Sample client A', 'Sample client B', 'Sample client C']
  let r = 7
  const rnd = () => { r = (r * 9301 + 49297) % 233280; return r / 233280 }
  for (let a = 100; a >= 1; a--) {
    const n = Math.floor(rnd() * (a < 30 ? 4 : 3))
    for (let k = 0; k < n; k++) {
      const i = Math.floor(rnd() * 5), took = 1 + Math.floor(rnd() * 6), late = rnd() < 0.2 ? 1 + Math.floor(rnd() * 2) : 0
      const t: any = T('Past work ' + (tasks.length + 1), cl[Math.floor(rnd() * 3)], svc[i], who[i], null, 'founder', 'Shared with client', -a + took - late)
      t.created_at = new Date(Date.now() - a * 864e5).toISOString()
      t.done_on = day(-a + took); if (-a + took <= 0) tasks.push(t)
    }
  }
}
const comments: any[] = []
const C = (kind: string, title: string, client: string, format: string, status: string, d: number, body: string) =>
  ({ id: nextId++, kind, title, client, format, platform: 'Instagram', author: 'Content & Social Media Coordinator', publish_date: day(d), status, body, links: [], idea_id: null, created_at: new Date().toISOString() })
const contentRows: any[] = [
  C('ideation', 'Festive offer: 5 reel concepts', 'Sample client A', 'Reel', 'Finalized', 6, 'Hook 1: "You have 3 days left..."\nHook 2: behind the scenes of the festive menu'),
  C('ideation', 'Customer story carousel', 'Sample client B', 'Carousel', 'Brainstorm', 10, 'Before / after, three slides, quote at the end'),
  C('copy', 'Trainer spotlight reel script', 'Sample client A', 'Reel', 'Writing', 3, 'HOOK:\nMeet the coach who...'),
]
// Colour labels, client logos and status history (25_workflow.sql, 26_task_board.sql).
;['Needs attention', '', '', 'Next in line', '', 'Carried forward', 'To be uploaded'].forEach((l, i) => { tasks[i].label = l; tasks[i].created_at = new Date(Date.now() - (i + 2) * 30 * 36e5).toISOString() })
tasks.forEach((t) => { t.label = t.label || ''; t.stage = null; t.content_id = null })
tasks.unshift({ ...T('Write copy: Trainer spotlight reel script', 'Sample client A', 'Content', 'coordinator', 'Content & Social Media Coordinator', 'founder', 'In progress', 2), label: '', stage: 'Write copy', content_id: contentRows[2].id })
const logos: any[] = []
const history: any[] = []
tasks.forEach((t) => { if (t.done_on) history.push({ id: nextId++, kind: 'task', item_id: t.id, from_status: null, to_status: 'To do', changed_by: null, changed_at: t.created_at }, { id: nextId++, kind: 'task', item_id: t.id, from_status: 'To do', to_status: 'Shared with client', changed_by: null, changed_at: new Date(t.done_on + 'T12:00').toISOString() }) })
// ?demo-old: the database before 26_task_board.sql (no labels, logos or history).
const OLD = new URLSearchParams(location.search).has('demo-old')
contentRows.push({ ...C('copy', 'Mislabelled caption', 'Sample client B', 'Static', 'Writing', -4, 'x'), label: 'Completed' })
const invites: any[] = []
// Client calendars (11_client_calendar.sql).
const calendars: any[] = []
const calItems: any[] = []
// Sample sign-ins: today and the last few days.
const at = (dayOff: number, h: number, m: number) => { const d = new Date(); d.setDate(d.getDate() + dayOff); d.setHours(h, m, 0, 0); return d.toISOString() }
const S = (uid: string, d: number, h1: number, m1: number, h2: number | null, m2: number, ended: boolean, device: string) =>
  ({ id: nextId++, user_id: uid, started_at: at(d, h1, m1), last_seen_at: h2 === null ? new Date().toISOString() : at(d, h2, m2), ended_at: ended && h2 !== null ? at(d, h2, m2) : null, device })
const sessions: any[] = [
  S('graphic-designer', 0, 9, 4, null, 0, false, 'Windows · Chrome'),
  S('video-editor', 0, 9, 32, 12, 48, true, 'Mac · Safari'),
  S('coordinator', 0, 10, 15, 11, 2, false, 'Android phone · Chrome'),
  S('paid-social-intern', -1, 9, 50, 18, 5, true, 'Windows · Edge'),
  S('content-intern', -1, 11, 0, 15, 40, true, 'iPhone · Safari'),
  S('graphic-designer', -2, 9, 10, 17, 55, true, 'Windows · Chrome'),
]

// Sample attendance: the last 5 weeks for every teammate (not the Founder), with statuses.
const attendance: any[] = []
const attStatus: any[] = []
{
  const ymd = (d: Date) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')
  let seed = 7
  const rnd = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280 }
  const team = people.filter((x) => !x.is_owner)
  for (let off = -35; off <= 0; off++) {
    const d = new Date(); d.setDate(d.getDate() + off)
    if (d.getDay() === 0) continue
    for (const p of team) {
      if (off < 0 && rnd() < 0.1) continue // absent
      if (off === 0 && (p.id === 'paid-social-intern' || p.id === 'content-intern')) continue // not in yet today
      const t = (h: number) => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setTime(x.getTime() + h * 3600e3); return x }
      const start = 9 + rnd() * 1.2
      const now = Date.now() / 3600e3 - t(0).getTime() / 3600e3
      const missed = off < 0 && rnd() < 0.07
      const end = off === 0 ? null : start + 7 + rnd() * 2.5
      const id = nextId++
      const plan: Array<[string, number]> = [['Working', start], ['In a meeting', start + 0.5 + rnd()], ['Working', start + 2], ['Lunch', start + 3.5 + rnd() * 0.5], ['Working', start + 4.4], ['Break', start + 6.2], ['Working', start + 6.5]]
      if (rnd() < 0.2) plan.push(['Personal time', start + 7], ['Working', start + 7.5])
      const segs = plan.filter(([, h]) => (end === null ? h < now : h < end))
      if (!segs.length) continue
      const lastStart = segs[segs.length - 1][1]
      const out = end === null ? null : missed ? t(18.5) : t(end)
      void lastStart
      attendance.push({ id, user_id: p.id, day: ymd(d), punch_in: t(start).toISOString(), punch_out: out ? out.toISOString() : null, auto_out: missed })
      segs.forEach(([st, h], i) => {
        const next = segs[i + 1]?.[1]
        const ended = next !== undefined ? t(next) : out
        attStatus.push({ id: nextId++, attendance_id: id, user_id: p.id, status: st, started_at: t(h).toISOString(), ended_at: ended ? ended.toISOString() : null })
      })
    }
  }
}
// Sample leave requests.
const L = (uid: string, type: string, a: number, b: number, status: string, reason: string, ago: number) =>
  ({ id: nextId++, user_id: uid, leave_type: type, start_date: day(a), end_date: day(b), reason, status, decided_at: status === 'Pending' ? null : new Date(Date.now() - ago * 864e5 + 36e5).toISOString(), decision_note: '', created_at: new Date(Date.now() - ago * 864e5).toISOString() })
const leaves: any[] = [
  L('video-editor', 'Planned', 9, 11, 'Pending', 'My cousin’s wedding in Kozhikode. I will deliver the brand reel edit before I leave and keep my phone on for urgent fixes.', 1),
  L('content-intern', 'Unplanned', 2, 2, 'Pending', 'University exam was rescheduled to this day, I need to attend. I will post the scheduled stories in the morning.', 0),
  L('graphic-designer', 'Sick', -6, -6, 'Approved', 'High fever since last night, doctor advised rest for a day.', 7),
]
const todayYmd = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') }

// Meetings + Google Calendar (demo: connection kept per tab, events are pretend).
const meetings: any[] = []
const gcalOn = { has: (id: string) => (sessionStorage.getItem('demo-gcal') || '').split(',').includes(id), add: (id: string) => sessionStorage.setItem('demo-gcal', id), delete: (_id: string) => sessionStorage.removeItem('demo-gcal'), list: () => (sessionStorage.getItem('demo-gcal') || '').split(',').filter(Boolean) }
const KEY = 'shaff-demo-user'
// Preview: open straight in as the Founder (no login page). ?demo-as=<id> signs in as someone else; Sign out still shows the login page.
{ const q = new URLSearchParams(location.search).get('demo-as'); if (q) sessionStorage.setItem(KEY, q); else if (!sessionStorage.getItem(KEY) && !sessionStorage.getItem(KEY + '-out')) sessionStorage.setItem(KEY, 'founder') }
const meId = () => sessionStorage.getItem(KEY)
const me = () => people.find((p) => p.id === meId()) || null
const full = (p: any) => p && (p.is_owner || p.role_title === 'Founder & Creative Director' || p.role_title === 'Web Developer & Search Marketing Specialist')
// Client calendars: hi@shaffedits.com only, like the database rule (11_client_calendar.sql).
const calOwner = () => { const p = me(); return !!p && p.is_owner && p.status === 'approved' && p.email === 'hi@shaffedits.com' }
const CAL_TABLES = ['client_calendars', 'calendar_items', 'salary_people', 'money_entries']
// 40_look_everywhere.sql: the web developer may look at everything.
const looks = () => !OLD && meId() === 'web-developer'
const sees = (t: any) => { const p = me(); if (!p) return false; return full(p) || t.owner_id === p.id || t.created_by === p.id || (t.assignee_role && t.assignee_role === p.role_title) || (t.co_owner_ids || []).includes(p.id) || (t.co_roles || []).includes(p.role_title) }
const listeners: Array<(ev: string, s: any) => void> = []
const session = () => (me() ? { user: { id: me().id, email: me().email } } : null)

const proposals: any[] = []
const leads: any[] = [
  { id: nextId++, name: 'Sample lead café', contact_person: 'Arjun', phone: '+91 90000 11111', email: '', instagram: '@samplecafe', location: 'Chennai', source: 'Instagram', services: ['Content', 'Meta Ads'], budget: 30000, stage: 'Meeting', follow_up: day(-1), notes: 'Wants reels + ads for the new outlet.', created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  ...([['Sample salon', 'Referral', 'Proposal sent', 45000, 2, 4], ['Sample gym', 'Instagram', 'New', 25000, 0, 1], ['Sample bakery', 'Website', 'Won', 35000, null, 20], ['Sample clinic', 'WhatsApp', 'Lost', 60000, null, 40], ['Sample boutique', 'Instagram', 'Contacted', 20000, 1, 9], ['Sample cafe 2', 'Ads', 'Negotiating', 55000, 3, 14], ['Sample studio', 'Referral', 'Won', 40000, null, 55], ['Sample hotel', 'Cold outreach', 'New', 90000, 0, 3], ['Sample store', 'Instagram', 'Meeting', 30000, -2, 25], ['Sample school', 'Website', 'Lost', 50000, null, 70]] as const)
    .map(([name, source, stage, budget, f, a]) => ({ id: nextId++, name, contact_person: '', phone: '', email: '', instagram: '', location: 'Chennai', source, services: ['Content'], budget, stage, follow_up: f === null ? null : day(f), notes: '', created_at: new Date(Date.now() - a * 864e5).toISOString(), updated_at: new Date().toISOString() })),
]
const clients: any[] = [
  { id: nextId++, name: 'Sample client A', contact_person: 'Priya', phone: '+91 98765 43210', email: 'priya@example.com', instagram: '@sampleclienta', website: 'example.com', location: 'Chennai', services: ['Content', 'Video', 'Website'], monthly_fee: 45000, start_date: '2026-06-01', status: 'Active', notes: '', updated_at: new Date().toISOString() },
  ...([['Sample client B', 38000, 'Active', ['Content', 'Design']], ['Sample client C', 52000, 'Active', ['Meta Ads', 'Content', 'SEO']], ['Sample client D', 30000, 'Onboarding', ['Website']], ['Sample client E', 25000, 'Paused', ['Content']]] as const)
    .map(([name, fee, status, services]) => ({ id: nextId++, name, contact_person: '', phone: '', email: '', instagram: '', website: '', location: 'Chennai', services: [...services], monthly_fee: fee, start_date: '2026-09-01', status, notes: '', updated_at: new Date().toISOString() })),
]
const hrDocs: any[] = []
// 41_salary.sql: made-up pay and expenses.
const salaryPeople: any[] = [['coordinator', 'Content & Social Media Coordinator', 'Full-time', 28000], ['video-editor', 'Video Editor', 'Full-time', 25000], ['content-intern', 'Content & Social Media Intern', 'Part-time intern', 6000], [null, 'Sample freelancer', 'Freelancer', null]]
  .map(([profile_id, name, kind, monthly_pay]) => ({ id: nextId++, profile_id, name, kind, monthly_pay, start_month: null, active: true, notes: '' }))
const moneyRows: any[] = [1, 2].flatMap((back) => {
  const d = new Date(); const m = new Date(d.getFullYear(), d.getMonth() - back, 1); const month = m.getFullYear() + '-' + String(m.getMonth() + 1).padStart(2, '0') + '-01'
  const E = (kind: string, category: string, label: string, amount: number, x: any = {}) => ({ id: nextId++, month, kind, category, label, amount, person_id: null, client_id: null, paid_on: month, repeats: false, source_key: null, notes: '', ...x })
  return [E('income', 'Client retainers', 'Sample client B', 38000), E('income', 'One-off projects', 'Sample brand film', back === 1 ? 60000 : 20000),
    ...salaryPeople.filter((p) => p.monthly_pay).map((p) => E('expense', p.kind === 'Full-time' ? 'Salaries' : 'Stipends', p.name, p.monthly_pay, { person_id: p.id, source_key: 'pay:' + p.id })),
    E('expense', 'Office rent', 'Studio rent', 15000, { repeats: true }), E('expense', 'Software and subscriptions', 'Editing software', 4500, { repeats: true }), E('expense', 'Models and talent', 'Model, sample shoot', 5000, { paid_on: null })]
})
const driveFiles: any[] = []
// ?demo-past: two tasks already deleted a month after completion (43_clear_completed.sql).
const pastTasks: any[] = ['Old reel edit', 'Old teaser edit'].map((t) => ({ ...T(t, 'Sample client A', 'Video', 'video-editor', null, 'founder', 'Shared with client', -1), id: nextId++, created_at: new Date(Date.now() - 3 * 864e5).toISOString(), done_on: day(-1), completed_at: new Date(Date.now() - 864e5).toISOString() }))
const clientDrive: any[] = []
function table(name: string): any[] {
  if (name === 'drive_files') return driveFiles
  if (name === 'task_refs') { const ids = new Set(tasks.filter(sees).map((t) => t.id)); return taskRefs.filter((r) => ids.has(r.task_id)).sort((a, b) => a.id - b.id) }
  if (name === 'client_drive') return clientDrive
  if (name === 'proposals') return full(me()) ? proposals : []
  if (name === 'leads') return full(me()) ? leads : []
  if (name === 'hr_documents') return full(me()) ? hrDocs : []
  if (name === 'clients') return full(me()) ? clients : []
  if (name === 'salary_people') return calOwner() ? salaryPeople : []
  if (name === 'money_entries') return calOwner() ? moneyRows : []
  if (name === 'profiles') return full(me()) ? people : people.filter((p) => p.id === meId())
  if (name === 'tasks') return tasks.filter(sees)
  if (name === 'past_tasks') return new URLSearchParams(location.search).has('demo-past') ? pastTasks.filter(sees) : []
  if (name === 'client_logos') return logos
  if (name === 'status_history') return history
  if (name === 'task_comments') { const ids = new Set(tasks.filter(sees).map((t) => t.id)); return comments.filter((c) => ids.has(c.task_id)) }
  if (name === 'member_invites') return full(me()) ? invites : []
  if (name === 'content_entries') return contentRows
  if (name === 'client_calendars') return calOwner() || looks() ? calendars : []
  if (name === 'calendar_items') return calOwner() || looks() ? calItems : []
  if (name === 'meetings') return full(me()) ? meetings : meetings.filter((m) => m.attendees.includes(meId()) || m.created_by === meId())
  if (name === 'leave_requests') return me()?.is_owner || looks() ? leaves : leaves.filter((x) => x.user_id === meId())
  if (name === 'attendance') return me()?.is_owner || looks() ? attendance : attendance.filter((x) => x.user_id === meId())
  if (name === 'attendance_status') return me()?.is_owner || looks() ? attStatus : attStatus.filter((x) => x.user_id === meId())
  if (name === 'member_sessions') return full(me()) ? sessions : sessions.filter((x) => x.user_id === meId())
  return []
}
const taskRefs: any[] = [] // 27_task_refs.sql
const store = (name: string) => (name === 'task_refs' ? taskRefs : name === 'salary_people' ? salaryPeople : name === 'money_entries' ? moneyRows : name === 'hr_documents' ? hrDocs : name === 'drive_files' ? driveFiles : name === 'client_drive' ? clientDrive : name === 'leads' ? leads : name === 'clients' ? clients : name === 'proposals' ? proposals : name === 'meetings' ? meetings : name === 'content_entries' ? contentRows : name === 'client_calendars' ? calendars : name === 'calendar_items' ? calItems : name === 'profiles' ? people : name === 'tasks' ? tasks : name === 'task_comments' ? comments : invites)

// 36_share_to_calendar.sql, shortened: a post's name and type are its task's, and sharing places it by due date.
const key = (x: string) => (x || '').trim().toLowerCase().replace(/\s+/g, ' ')
const typeOf = (t: any) => (t.format === 'Story' ? 'Stories' : t.format)
const openSlot = (i: any) => !i.task_id && !i.title && !i.caption && !i.notes && !i.post_date && !i.reel_date && i.status === 'Planned'
const offCal = (id: number) => { const it = calItems.find((i) => i.content_id === id); if (it) Object.assign(it, { content_id: null, title: '', caption: '', notes: '', post_date: null, reel_date: null, status: 'Planned' }) }
/** 39_content_to_calendar.sql, shortened. */
function placeDemo(id: number, week: number | null, month: string | null, create: (client: string, start: string) => void) {
  const c = contentRows.find((x) => x.id === id)
  if (week === null) { offCal(id); c.calendar_week = c.calendar_month = null; return { calendar_id: null, month: null } }
  if (!c.client.trim()) throw new Error('Choose the client first')
  if (!c.title.trim()) throw new Error('Give it a title first')
  const mon = month!, [y, m] = mon.split('-').map(Number)
  const no = (k: any) => { const [cy, cm] = k.start_month.split('-').map(Number); return (y - cy) * 12 + m - cm + 1 }
  const mine = () => calendars.filter((k) => key(k.client_name) === key(c.client))
  const now = day(0).slice(0, 7) + '-01', ahead = (y - +now.slice(0, 4)) * 12 + m - +now.slice(5, 7)
  if (!mine().length) create(c.client, ahead > 0 && ahead < 3 ? now : mon)
  const k = mine().find((x) => no(x) >= 1 && no(x) <= x.months)
  if (!k) throw new Error('The calendar for ' + c.client + ' does not cover this month. Change the publish date, or ask the Founder to make the calendar longer')
  const list = calItems.filter((i) => i.calendar_id === k.id && i.month_no === no(k) && i.week_no === week)
  let it = list.find((i) => i.content_id === id)
  if (!it) {
    offCal(id)
    it = list.find((i) => openSlot(i) && !i.content_id && i.content_type === typeOf(c))
    if (!it) { it = { calendar_id: k.id, month_no: no(k), week_no: week, slot: Math.max(0, ...list.map((i) => i.slot)) + 1, caption: '', notes: '', reel_date: null, post_date: null, status: 'Planned' }; calItems.push(it) }
  }
  Object.assign(it, { content_id: id, title: c.title.trim(), content_type: typeOf(c) })
  Object.assign(c, { calendar_week: week, calendar_month: mon })
  return { calendar_id: k.id, month: mon }
}
function followTask(t: any) {
  if (t.status !== 'Shared with client' || t.delivery === 'Not delivered') t.shared_at = null
  const it = calItems.find((i) => i.task_id === t.id)
  if (!it) return
  const c = calendars.find((x) => x.id === it.calendar_id)
  if (key(c.client_name) !== key(t.client)) { Object.assign(it, { task_id: null, title: '', caption: '', notes: '', post_date: null, reel_date: null, status: 'Planned' }); t.shared_at = null; return }
  it.title = t.title.trim() || it.title
  it.content_type = typeOf(t) || it.content_type
}
function shareTaskDemo(id: number, format: string, create: (client: string, start: string) => number) {
  const t = tasks.find((x) => x.id === id)
  const [y, m, d] = t.due.split('-').map(Number)
  const mine = calendars.filter((c) => key(c.client_name) === key(t.client))
  const monthIn = (c: any) => { const [cy, cm] = c.start_month.split('-').map(Number); return (y - cy) * 12 + m - cm + 1 }
  let c = mine.find((x) => monthIn(x) >= 1 && monthIn(x) <= x.months)
  let it: any = null
  if (format) {
    if (!c && mine.length) throw new Error('The calendar for ' + t.client + ' does not cover this due date. Change the due date, or add a calendar for that month.')
    if (!c) { const cid = create(t.client, t.due.slice(0, 7) + '-01'); c = calendars.find((x) => x.id === cid) }
    const month_no = monthIn(c), week_no = Math.min(4, Math.floor((d - 1) / 7) + 1)
    t.format = format
    const week = calItems.filter((i) => i.calendar_id === c.id && i.month_no === month_no && i.week_no === week_no)
    it = calItems.find((i) => i.task_id === id) || week.find((i) => !i.task_id && key(i.title) === key(t.title)) || week.find((i) => openSlot(i) && i.content_type === typeOf(t))
    if (!it) { it = { calendar_id: c.id, month_no, week_no, slot: Math.max(0, ...week.map((i) => i.slot)) + 1, caption: '', notes: '', reel_date: null, status: 'Planned' }; calItems.push(it) }
    Object.assign(it, { task_id: id, title: t.title, content_type: typeOf(t), post_date: t.due, status: 'Delivered' })
  } else c = c || mine[0]
  if (t.status !== 'Shared with client') history.push({ id: nextId++, kind: 'task', item_id: id, from_status: t.status, to_status: 'Shared with client', changed_by: meId(), changed_at: new Date().toISOString() })
  Object.assign(t, { status: 'Shared with client', delivery: 'Delivered to client', label: '', format, done_on: t.done_on || day(0), shared_at: new Date().toISOString() })
  return { calendar_id: c?.id ?? null, month_no: it?.month_no ?? null, week_no: it?.week_no ?? null }
}

function from(name: string) {
  let op = 'select'
  let patch: any = null
  let one = false
  const filt: Array<[string, any]> = []
  const cmp: Array<(x: any) => boolean> = []
  let cols = '', part: [number, number] | null = null
  const q: any = {
    select: (c = '') => { cols = c; return q }, order: () => q, limit: () => q, range: (a: number, b: number) => { part = [a, b]; return q },
    eq: (k: string, v: any) => { filt.push([k, v]); return q },
    is: (k: string, v: any) => { filt.push([k, v]); return q },
    gte: (k: string, v: any) => { cmp.push((x) => x[k] >= v); return q },
    lte: (k: string, v: any) => { cmp.push((x) => x[k] <= v); return q },
    in: (k: string, v: any[]) => { cmp.push((x) => v.includes(x[k])); return q },
    maybeSingle: () => { one = true; return q }, single: () => { one = true; return q },
    upsert: (rows: any) => {
      if (name === 'client_drive') { const hit = clientDrive.find((x) => x.client_key === rows.client_key); if (hit) Object.assign(hit, rows); else clientDrive.push({ ...rows }); return q }
      if (name === 'client_logos') { if (OLD) { op = 'denied'; return q } const hit = logos.find((x) => x.client_key === rows.client_key); if (hit) Object.assign(hit, rows); else logos.push({ ...rows }); return q }
      if (!calOwner()) { op = 'denied'; return q }
      for (const r of rows) {
        const hit = calItems.find((x) => x.calendar_id === r.calendar_id && x.month_no === r.month_no && x.week_no === r.week_no && x.slot === r.slot)
        if (hit) Object.assign(hit, r); else calItems.push({ ...r })
      }
      return q
    },
    insert: (r: any) => { op = 'insert'; patch = r; return q },
    update: (p: any) => { op = 'update'; patch = p; return q },
    delete: () => { op = 'delete'; return q },
    then: (res: any, rej: any) => {
      let data: any
      if (OLD && name === 'tasks' && (/co_roles/.test(cols) || (patch && 'co_roles' in patch))) return Promise.resolve({ data: null, error: { code: '42703', message: 'column tasks.co_owner_ids does not exist' } }).then(res, rej)
      if (op === 'update' && patch && 'id' in patch) return Promise.resolve({ data: null, error: { code: '428C9', message: 'column "id" can only be updated to DEFAULT' } }).then(res, rej) // like the real database
      if (OLD && /calendar_week|content_id/.test(cols) && name !== 'tasks') return Promise.resolve({ data: null, error: { code: '42703', message: 'column calendar_week or content_id does not exist' } }).then(res, rej)
      if (OLD && name === 'leads' && (/website/.test(cols) || (patch && 'website' in patch))) return Promise.resolve({ data: null, error: { code: '42703', message: 'column leads.website does not exist' } }).then(res, rej)
      if (OLD && name === 'task_refs') return Promise.resolve({ data: null, error: { code: '42P01', message: 'relation public.task_refs does not exist' } }).then(res, rej)
      if (OLD && (name === 'client_logos' || name === 'status_history' || (name === 'tasks' && (/label/.test(cols) || (patch && 'label' in patch))))) return Promise.resolve({ data: null, error: { code: '42703', message: name === 'tasks' ? 'column tasks.label does not exist' : 'relation public.' + name + ' does not exist' } }).then(res, rej)
      if (op === 'denied' || (op === 'insert' && CAL_TABLES.includes(name) && !calOwner())) {
        return Promise.resolve({ data: null, error: { message: 'new row violates row-level security policy' } }).then(res, rej)
      }
      if (op === 'insert' && Array.isArray(patch)) { patch.forEach((x: any) => store(name).push({ id: nextId++, ...x })); return Promise.resolve({ data: null, error: null }).then(res, rej) }
      if (op === 'insert') {
        const p = me()
        data = name === 'task_comments'
          ? { id: nextId++, author_id: p.id, author_name: p.full_name, created_at: new Date().toISOString(), ...patch }
          : name === 'member_invites' ? { created_at: new Date().toISOString(), ...patch }
            : name === 'drive_files' || name === 'task_refs' ? { id: nextId++, added_by: p.id, added_at: new Date().toISOString(), ...patch }
            : name === 'proposals' || name === 'clients' || name === 'leads' || name === 'hr_documents' ? { id: nextId++, created_at: new Date().toISOString(), updated_at: new Date().toISOString(), ...patch }
            : { id: nextId++, created_by: p.id, created_at: new Date().toISOString(), done_on: null, notes: '', ...patch }
        store(name).unshift(data)
      } else {
        const rows = table(name).filter((x) => filt.every(([k, v]) => x[k] === v) && cmp.every((f) => f(x)))
        // Like the database trigger: every status change is kept.
        if (op === 'update' && patch.status && (name === 'tasks' || name === 'content_entries')) rows.forEach((x) => { if (x.status !== patch.status) history.push({ id: nextId++, kind: name === 'tasks' ? 'task' : 'content', item_id: x.id, from_status: x.status, to_status: patch.status, changed_by: meId(), changed_at: new Date().toISOString() }) })
        if (op === 'update' && name === 'tasks') ((window as any).demoWrites ||= []).push(patch) // for checks
        if (op === 'update') rows.forEach((x) => Object.assign(x, patch, name === 'proposals' || name === 'clients' || name === 'leads' || name === 'hr_documents' ? { updated_at: new Date().toISOString() } : {}))
        if (op === 'update' && name === 'tasks') rows.forEach(followTask)
        if (op === 'update' && name === 'content_entries') rows.forEach((x) => { const it = calItems.find((i) => i.content_id === x.id); if (!it) return; if ('client' in patch) { offCal(x.id); x.calendar_week = x.calendar_month = null } else { it.title = x.title.trim() || it.title; it.content_type = typeOf(x) } })
        if (op === 'delete' && name === 'content_entries') rows.forEach((x) => offCal(x.id))
        if (op === 'delete') { const s = store(name); rows.forEach((x) => s.splice(s.indexOf(x), 1)) }
        if (op === 'delete' && name === 'tasks') rows.forEach((x) => { for (let i = taskRefs.length - 1; i >= 0; i--) if (taskRefs[i].task_id === x.id) taskRefs.splice(i, 1) })
        data = one ? rows[0] || null : part ? rows.slice(part[0], part[1] + 1) : rows
      }
      return Promise.resolve({ data, error: null }).then(res, rej)
    },
  }
  return q
}

export function createClient() {
  return {
    from,
    // Live updates: nothing changes behind your back in the demo.
    channel: () => { const c: any = { on: () => c, subscribe: () => c }; return c },
    removeChannel: async () => 'ok',
    functions: {
      invoke: async (_n: string, { body }: any) => {
        const p = me()
        if (!p) return { data: null, error: { message: 'Not signed in' } }
        if (body.action === 'auth_url') { gcalOn.add(p.id); return { data: { url: body.redirect_uri + '?code=demo&state=gcal' }, error: null } }
        if (body.action === 'connect') { gcalOn.add(p.id); return { data: { ok: true, email: p.email }, error: null } }
        if (body.action === 'drive_token') return { data: gcalOn.has(p.id) ? { ok: true, token: 'demo', expires_in: 3600 } : { ok: false, reason: 'not_connected' }, error: null }
        if (body.action === 'disconnect') { gcalOn.delete(p.id); return { data: { ok: true }, error: null } }
        if (body.action === 'sync') {
          const m = body.source === 'meeting' ? meetings.find((x) => x.id === body.id) : null
          if (m && m.with_meet) m.meet_link = 'https://meet.google.com/demo-' + m.id
          return { data: { ok: true, meet: m?.meet_link || '', results: [{ uid: p.id, ok: true }] }, error: null }
        }
        return { data: null, error: { message: 'Unknown action' } }
      },
    },
    rpc: async function rpc(fn: string, args: any = {}): Promise<any> {
      const p = me()
      const token = () => Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2)
      if ((fn === 'create_client_calendar' || fn === 'new_calendar_link' || fn === 'set_calendar_months') && !calOwner()) return { data: null, error: { message: 'Not allowed' } }
      if (fn === 'create_client_calendar') {
        const id = nextId++
        const months = args.p_months || 3
        calendars.push({ id, client_name: args.p_client.trim(), start_month: args.p_start, months, share_token: token(), share_enabled: false })
        for (let m = 1; m <= months; m++) for (let w = 1; w <= 4; w++) ['Reel', 'Static', 'Reel', 'Carousel', 'Stories'].forEach((type, i) =>
          calItems.push({ calendar_id: id, month_no: m, week_no: w, slot: i + 1, content_type: type, title: '', reel_date: null, post_date: null, caption: '', notes: '', status: 'Planned' }))
        return { data: id, error: null }
      }
      if (fn === 'can_look_everywhere') return OLD ? { data: null, error: { code: 'PGRST202', message: 'not found' } } : { data: looks(), error: null }
      if (fn === 'place_content_on_calendar') {
        if (!p || !(full(p) || /^Content & Social/.test(p.role_title))) return { data: null, error: { code: 'P0001', message: 'Only the content team can put content on the calendar' } }
        const create = (client: string, start: string) => {
          const id = nextId++
          calendars.push({ id, client_name: client.trim(), start_month: start, months: 3, share_token: token(), share_enabled: false })
          for (let m = 1; m <= 3; m++) for (let w = 1; w <= 4; w++) ['Reel', 'Static', 'Reel', 'Carousel', 'Stories'].forEach((type, i) => calItems.push({ calendar_id: id, month_no: m, week_no: w, slot: i + 1, content_type: type, title: '', reel_date: null, post_date: null, caption: '', notes: '', status: 'Planned' }))
        }
        try { return { data: placeDemo(args.p_copy, args.p_week, args.p_month, create), error: null } } catch (e) { return { data: null, error: { code: 'P0001', message: (e as Error).message } } }
      }
      if (fn === 'share_task_to_calendar') {
        if (!calOwner()) return { data: null, error: { code: 'P0001', message: 'Only hi@shaffedits.com can share to the client calendar' } }
        try {
          return { data: shareTaskDemo(args.p_task, args.p_format, (client, start) => { rpc('create_client_calendar', { p_client: client, p_start: start }); return calendars[calendars.length - 1].id }), error: null }
        } catch (e) { return { data: null, error: { code: 'P0001', message: (e as Error).message } } }
      }
      if (fn === 'set_calendar_months') {
        const c = calendars.find((x) => x.id === args.p_id)
        for (let i = calItems.length - 1; i >= 0; i--) if (calItems[i].calendar_id === c.id && calItems[i].month_no > args.p_months) calItems.splice(i, 1)
        for (let m = c.months + 1; m <= args.p_months; m++) for (let w = 1; w <= 4; w++) ['Reel', 'Static', 'Reel', 'Carousel', 'Stories'].forEach((type, i) =>
          calItems.push({ calendar_id: c.id, month_no: m, week_no: w, slot: i + 1, content_type: type, title: '', reel_date: null, post_date: null, caption: '', notes: '', status: 'Planned' }))
        c.months = args.p_months
        return { data: null, error: null }
      }
      if (fn === 'new_calendar_link') { const c = calendars.find((x) => x.id === args.p_id); c.share_token = token(); return { data: c.share_token, error: null } }
      if (fn === 'shared_calendar') {
        const c = calendars.find((x) => x.share_token === args.p_token && x.share_enabled)
        // Like the database: no ids, no reel dates on the client link.
        return { data: c ? { client_name: c.client_name, start_month: c.start_month, months: c.months, items: calItems.filter((i) => i.calendar_id === c.id).map(({ calendar_id: _c, reel_date: _r, id: _i, task_id: _t, ...x }) => x) } : null, error: null }
      }
      if (fn === 'meeting_people') return { data: p ? people.filter((x) => x.status === 'approved').map((x) => ({ id: x.id, full_name: x.full_name, role_title: x.role_title, founder: x.is_owner })) : [], error: null }
      if (fn === 'can_make_meetings') return { data: !!p && (full(p) || p.id === 'coordinator' || p.id === 'video-editor'), error: null } // the video editor stands for someone in meeting_makers
      if (fn === 'client_names') return { data: p ? clients.filter((c) => !c.hidden).map((c) => ({ name: c.name })) : [], error: null }
      if (fn === 'my_calendar') return { data: [{ connected: !!p && gcalOn.has(p.id), google_email: p && gcalOn.has(p.id) ? p.email : '' }], error: null }
      if (fn === 'calendar_connected_ids') return { data: gcalOn.list(), error: null }
      if (fn === 'session_start' && p) { const r = { id: nextId++, user_id: p.id, started_at: new Date().toISOString(), last_seen_at: new Date().toISOString(), ended_at: null, device: args.p_device || '' }; sessions.unshift(r); return { data: r.id, error: null } }
      if (fn === 'request_leave' && p) {
        const r = { id: nextId++, user_id: p.id, leave_type: args.p_type, start_date: args.p_start, end_date: args.p_end, reason: args.p_reason, status: 'Pending', decided_at: null, decision_note: '', created_at: new Date().toISOString() }
        if (leaves.some((x) => x.user_id === p.id && ['Pending', 'Approved'].includes(x.status) && x.start_date <= r.end_date && x.end_date >= r.start_date)) return { data: null, error: { message: 'You already have leave on some of these dates' } }
        leaves.unshift(r); return { data: r, error: null }
      }
      if (fn === 'cancel_leave' && p) { const r = leaves.find((x) => x.id === args.p_id && x.user_id === p.id && x.status === 'Pending'); if (r) r.status = 'Cancelled'; return { data: null, error: null } }
      if (fn === 'decide_leave' && p) {
        if (!p.is_owner) return { data: null, error: { message: 'Only the Founder can approve leave' } }
        const r = leaves.find((x) => x.id === args.p_id && x.status === 'Pending')
        if (!r) return { data: null, error: { message: 'This request was already decided or withdrawn' } }
        r.status = args.p_approve ? 'Approved' : 'Denied'; r.decided_at = new Date().toISOString(); r.decision_note = args.p_note || ''
        return { data: r, error: null }
      }
      if (fn === 'auto_punch_out') {
        for (const r of attendance.filter((x) => !x.punch_out)) {
          const cut = new Date(r.day + 'T18:30:00'), eod = new Date(r.day + 'T00:00:00'); eod.setDate(eod.getDate() + 1)
          const pin = new Date(r.punch_in)
          const at = pin < cut ? cut : eod
          if (Date.now() < at.getTime()) continue
          r.punch_out = at.toISOString(); r.auto_out = true
          attStatus.filter((x) => x.attendance_id === r.id && !x.ended_at).forEach((x) => { x.ended_at = new Date(Math.max(at.getTime(), new Date(x.started_at).getTime())).toISOString() })
        }
        return { data: 0, error: null }
      }
      if (fn === 'punch_in' && p) {
        let r = attendance.find((x) => x.user_id === p.id && !x.punch_out)
        if (!r) {
          r = { id: nextId++, user_id: p.id, day: todayYmd(), punch_in: new Date().toISOString(), punch_out: null }
          attendance.push(r)
          attStatus.push({ id: nextId++, attendance_id: r.id, user_id: p.id, status: 'Working', started_at: r.punch_in, ended_at: null })
        }
        return { data: r, error: null }
      }
      if ((fn === 'punch_out' || fn === 'set_work_status') && p) {
        const now = new Date().toISOString()
        const r = attendance.find((x) => x.user_id === p.id && !x.punch_out)
        if (!r) return { data: null, error: fn === 'set_work_status' ? { message: 'Punch in first' } : null }
        attStatus.filter((x) => x.user_id === p.id && !x.ended_at).forEach((x) => { x.ended_at = now })
        if (fn === 'punch_out') r.punch_out = now
        else attStatus.push({ id: nextId++, attendance_id: r.id, user_id: p.id, status: args.p_status, started_at: now, ended_at: null })
        return { data: r, error: null }
      }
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
        sessionStorage.removeItem(KEY + '-out')
        return { data: { session: session() }, error: null }
      },
      signOut: async () => { sessionStorage.removeItem(KEY); sessionStorage.setItem(KEY + '-out', '1'); return { error: null } },
      signUp: async () => ({ data: { user: { identities: [{}] }, session: null }, error: null }),
      signInWithOAuth: async () => ({ error: { message: 'Google sign-in is not enabled in demo mode' } }),
      resetPasswordForEmail: async () => ({ error: null }),
      updateUser: async () => ({ error: null }),
    },
  }
}
