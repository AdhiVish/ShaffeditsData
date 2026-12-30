// The chat box's own answering engine. It works out what a question is about, looks it up in the
// tracker data it is given, and says so when the answer is not there. No AI service is used and nothing
// leaves the browser. Chat.tsx collects the data (World) with the signed-in person's own access.

export interface Work { kind: 'task' | 'content'; type: string; title: string; client: string; people: string[]; roles: string[]; status: string; due: number | null; time: string; done: boolean; doneOn: number | null; late: boolean; notes: string }
export interface Meet { title: string; people: string[]; day: number; time: string; agenda: string }
export interface Away { person: string; type: string; from: number; to: number; status: string }
export interface Day { person: string; day: number; in: string; out: string; worked: string; now: string }
export interface Contact { name: string; status: string; contact: string; phone: string; email: string; instagram: string; website: string; location: string; services: string[]; money: number | null; date: number | null; notes: string; /** Leads: where it came from, and the day it was added. */ source: string; added: number | null }
export interface Offer { client: string; updated: number }
/** Everything the chat may use. null = this person has no access to it; 'failed' = it could not be loaded. Days are counted from today. */
export interface World {
  today: Date
  me: string
  /** Sees everyone's tasks / everyone's leave and attendance. */
  allTasks: boolean
  allDays: boolean
  team: Array<{ name: string; role: string }>
  work: Work[]
  meetings: Meet[] | 'failed'
  leave: Away[] | 'failed'
  days: Day[] | 'failed'
  clients: Contact[] | 'failed' | null
  leads: Contact[] | 'failed' | null
  offers: Offer[] | 'failed' | null
}

type Topic = 'task' | 'content' | 'client' | 'lead' | 'meeting' | 'leave' | 'attendance' | 'team' | 'offer'
interface Range { a: number; b: number; label: string }
/** What a question asks for. Kept so "and tomorrow?" can build on the question before it. */
export interface Ask { topic?: Topic; status?: string; range?: Range; people: string[]; client?: string; service?: string; nobody?: boolean; undated?: boolean }

const LIST = 8 // rows shown before "and N more"
const ATT_DAYS = 35 // Chat.tsx loads this many days of attendance
export const attendanceDays = ATT_DAYS

// ---- Words ------------------------------------------------------------------------------

const TOPICS: Array<[Topic, string]> = [
  ['meeting', 'meeting meetings call calls meet'],
  ['leave', 'leave leaves holiday holidays absent vacation'],
  ['attendance', 'attendance punched punch present working worked office hours login logged'],
  ['offer', 'proposal proposals quotation quotations quote quotes'],
  ['lead', 'lead leads prospect prospects enquiry enquiries'],
  ['content', 'content idea ideas copy copies reel reels carousel carousels story stories caption captions script scripts static'],
  ['task', 'task tasks work works job jobs due deadline deadlines assigned todo project projects deliverable deliverables'],
  ['client', 'client clients customer customers brand brands'],
  ['team', 'team member members staff employee employees intern interns teammate teammates role roles'],
]
const WORD_TOPIC = new Map(TOPICS.flatMap(([t, w]) => w.split(' ').map((x) => [x, t] as const)))

/** Phrase in the question -> status meant. First hit wins, so longer phrases come first. */
const STATUS: Array<[RegExp, string]> = [
  [/\b(overdue|late|delayed|missed)\b/, 'late'],
  [/\b(unfinished|incomplete|not (?:done|finished|completed?))\b/, 'open'],
  [/\b(in progress|ongoing|started)\b/, 'In progress'],
  [/\b(in review|under review|reviewing|for review|to review)\b/, 'In review'],
  [/\b(to do|todo|not started)\b/, 'To do'],
  [/\b(completed?|finish|finished|done|delivered|closed)\b/, 'done'],
  [/\b(proposal sent)\b/, 'Proposal sent'],
  [/\b(open|pending|remaining|left|waiting)\b/, 'open'],
  [/\b(approved)\b/, 'Approved'], [/\b(denied|rejected)\b/, 'Denied'],
  [/\b(new)\b/, 'New'], [/\b(contacted)\b/, 'Contacted'], [/\b(negotiating|negotiation)\b/, 'Negotiating'], [/\b(won|converted)\b/, 'Won'], [/\b(lost)\b/, 'Lost'],
  [/\b(onboarding)\b/, 'Onboarding'], [/\b(active)\b/, 'Active'], [/\b(paused)\b/, 'Paused'], [/\b(ended)\b/, 'Ended'],
]
/** Asking for one detail of a client or lead. */
const FIELDS: Array<[RegExp, keyof Contact, string]> = [
  [/\b(phone|mobile|number|whatsapp)\b/, 'phone', 'phone number'], [/\b(email|mail)\b/, 'email', 'email'], [/\b(website|site|url)\b/, 'website', 'website'],
  [/\b(instagram|insta)\b/, 'instagram', 'Instagram'], [/\b(location|address|city|located)\b/, 'location', 'location'],
  [/\b(fees?|budgets?|price|pay|paying|pays|amount|value|worth|revenue|money)\b/, 'money', 'amount'], [/\b(services?)\b/, 'services', 'services'],
  [/\b(contact|person)\b/, 'contact', 'contact person'], [/\b(notes?)\b/, 'notes', 'notes'],
]
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const MONTH_WORDS = 'january february march april june july august september october november december'
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
const KNOWN = new Set((DAYS.join(' ') + ' ' + MONTHS.join(' ') + ' ' + MONTH_WORDS + ' sept today tomorrow yesterday week month next last this follow followup followups busiest busy workload load most least free available available '
  + 'overdue late delayed missed unfinished incomplete progress ongoing started review reviewing completed complete finish finished done delivered closed open pending remaining left waiting approved denied rejected new contacted negotiating negotiation won converted lost onboarding active paused ended sent '
  + 'phone mobile number whatsapp email mail website site url instagram insta location address city located fee fees budget budgets price pay paying pays amount value worth revenue money service services contact person note notes').split(' ').concat([...WORD_TOPIC.keys()]))
/** Words that carry no meaning for the lookup. */
const SKIP = new Set(('a an the is are was were be been am do does did doing has have had having can could will would shall should may might must i me my mine myself we us our you your he she they them their his her it its that these those there here '
  + 'what whats which who whos whom whose when where why how many much of for to in on at by with from about and or but not no any all every each some also only just please pls tell show give list find get see know let lets want need check say look '
  + 'hi hello hey ok okay thanks thank now currently right current status update updates detail details info information total count summary summarise summarize day days happening going plan planned schedule scheduled everything everyone anyone anybody everybody someone somebody nobody people '
  + 'one ones more than then if so as up out off back time date long still yet already got gets assign assigned handling handle handles handled manages manage managing manager responsible anything something nothing overall came come reached arrived early without unassigned overview under into over between during until till after before soon coming upcoming recent recently latest currently within name names called tracker app shaff edits '
  + 'later first second good best big small same other another like been go went took take make made put use used per via etc yes').split(' '))

const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/['’]s\b/g, '').replace(/['’]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
const has = (text: string, phrase: string) => !!phrase && (' ' + text + ' ').includes(' ' + phrase + ' ')

/** One slip apart: a letter wrong, missing, extra, or two swapped. */
function near(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1 || a[0] !== b[0]) return false
  let i = 0
  while (i < a.length && a[i] === b[i]) i++
  const x = a.slice(i), y = b.slice(i)
  return x.slice(1) === y.slice(1) || x === y.slice(1) || x.slice(1) === y || (x.length > 1 && x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2))
}

// ---- Dates ------------------------------------------------------------------------------

const DAY = 864e5
const dateAt = (w: World, off: number) => new Date(w.today.getFullYear(), w.today.getMonth(), w.today.getDate() + off)
const offOf = (w: World, y: number, m: number, d: number) => Math.round((Date.UTC(y, m, d) - Date.UTC(w.today.getFullYear(), w.today.getMonth(), w.today.getDate())) / DAY)
function dayText(w: World, off: number): string {
  if (off === 0) return 'today'
  if (off === 1) return 'tomorrow'
  if (off === -1) return 'yesterday'
  const d = dateAt(w, off)
  return d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', ...(Math.abs(off) > 180 ? { year: 'numeric' } : {}) })
}
function readRange(w: World, q: string): Range | undefined {
  const dow = (w.today.getDay() + 6) % 7 // Monday = 0
  const y = w.today.getFullYear(), m = w.today.getMonth()
  const month = (k: number, label: string) => ({ a: offOf(w, y, m + k, 1), b: offOf(w, y, m + k + 1, 0), label })
  let x: RegExpMatchArray | null
  if (/\bday after tomorrow\b/.test(q)) return { a: 2, b: 2, label: 'on ' + dayText(w, 2) }
  if (/\btomorrow\b/.test(q)) return { a: 1, b: 1, label: 'tomorrow' }
  if (/\byesterday\b/.test(q)) return { a: -1, b: -1, label: 'yesterday' }
  if (/\b(today|tonight)\b/.test(q)) return { a: 0, b: 0, label: 'today' }
  if ((x = q.match(/\b(?:next|coming|in|within) (\d{1,3}) days?\b/))) return { a: 0, b: +x[1], label: `in the next ${+x[1]} days` }
  if ((x = q.match(/\b(?:last|past) (\d{1,3}) days?\b/))) return { a: -x[1], b: 0, label: `in the last ${+x[1]} days` }
  if (/\bnext week\b/.test(q)) return { a: 7 - dow, b: 13 - dow, label: 'next week' }
  if (/\b(last|past) week\b/.test(q)) return { a: -7 - dow, b: -1 - dow, label: 'last week' }
  if (/\bweek\b/.test(q)) return { a: -dow, b: 6 - dow, label: 'this week' }
  if (/\bnext month\b/.test(q)) return month(1, 'next month')
  if (/\b(last|past) month\b/.test(q)) return month(-1, 'last month')
  if (/\bmonth\b/.test(q)) return month(0, 'this month')
  const mon = '(' + MONTHS.join('|') + ')[a-z]*'
  x = q.match(new RegExp('\\b(\\d{1,2})(?:st|nd|rd|th)?(?: of)? ' + mon + '\\b'))
  const r = x ? [x[1], x[2]] : (x = q.match(new RegExp('\\b' + mon + ' (\\d{1,2})(?:st|nd|rd|th)?\\b'))) ? [x[2], x[1]] : null
  if (r && +r[0] >= 1 && +r[0] <= 31) {
    // No year given: the closest one, so "5 Jan" asked in December is next week.
    const off = [-1, 0, 1].map((k) => offOf(w, y + k, MONTHS.indexOf(r[1]), +r[0])).sort((a, b) => Math.abs(a) - Math.abs(b))[0]
    return { a: off, b: off, label: (Math.abs(off) > 1 ? 'on ' : '') + dayText(w, off) }
  }
  const d = DAYS.findIndex((n) => has(q, n))
  if (d >= 0) {
    const k = (d - w.today.getDay() + 7) % 7
    const off = new RegExp('\\blast ' + DAYS[d]).test(q) ? k - 7 : k
    return { a: off, b: off, label: (Math.abs(off) > 1 ? 'on ' : '') + dayText(w, off) }
  }
}

// ---- Writing the answer -----------------------------------------------------------------

const rupees = (n: number) => '₹' + n.toLocaleString('en-IN')
const cut = (s: string, n = 160) => { const t = s.replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n).trimEnd() + '…' : t }
const row = (...x: Array<string | false | null | undefined>) => '- ' + x.filter(Boolean).join(' · ')
const s = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`
/** Names in a heading: ** would break the bold. */
const plain = (x: string) => x.replace(/\*/g, '')
const and = (l: string[]) => (l.length < 2 ? l[0] || '' : l.slice(0, -1).join(', ') + ' and ' + l[l.length - 1])
function listed<T>(head: string, l: T[], f: (x: T) => string, page: string): string {
  return `**${plain(head)}${l.length ? ':' : ''}**` + (l.length ? '\n' + l.slice(0, LIST).map(f).join('\n') : '') + (l.length > LIST ? `\n…and ${l.length - LIST} more. See them all in ${page}.` : '')
}

const HELP = 'I only answer from what is in this tracker: tasks, ideas and copy, clients, leads, meetings, leave, attendance and the team.\n\nTry:\n- Which tasks are late?\n- What is due this week?\n- Who is on leave tomorrow?\n- Meetings today'
const FAILED = (what: string) => `I could not load ${what} just now. Check your connection and ask again.`
const NO_ACCESS = (what: string) => `You don’t have access to ${what}, so I can’t answer that.`

const within = (d: number | null, r?: Range) => !r || (d !== null && d >= r.a && d <= r.b)
const mineOr = (w: World, p: string) => (p === w.me ? 'you' : p)

function workLine(w: World, t: Work): string {
  const due = t.done ? 'finished' + (t.doneOn !== null ? ' ' + dayText(w, t.doneOn) : '') : t.due === null ? 'no date' : 'due ' + dayText(w, t.due) + (t.time ? ' ' + t.time : '') + (t.late ? ` (${s(-t.due, 'day')} late)` : '')
  return row(t.title || 'Untitled', t.client, and(t.people.length ? t.people : t.roles) || 'nobody yet', t.done ? null : t.status, due)
}

function workAnswer(w: World, a: Ask, found: Work[] | null, kind: 'task' | 'content'): string {
  const noun = kind === 'task' ? 'task' : 'idea or copy', nouns = kind === 'task' ? 'tasks' : 'ideas and copy'
  let l = (found || w.work).filter((t) => t.kind === kind)
  if (a.client) l = l.filter((t) => norm(t.client) === norm(a.client!))
  if (a.people.length) l = l.filter((t) => t.people.some((p) => a.people.includes(p)))
  if (a.service) l = l.filter((t) => norm(t.type) === a.service)
  if (a.nobody) l = l.filter((t) => !t.people.length)
  if (a.undated) l = l.filter((t) => t.due === null)
  const st = a.status
  let word = ''
  if (st === 'late') { l = l.filter((t) => t.late && within(t.due, a.range)); word = 'late ' }
  else if (st === 'done') { l = l.filter((t) => t.done && within(t.doneOn, a.range)).sort((x, y) => (y.doneOn ?? -9999) - (x.doneOn ?? -9999)); word = 'finished ' }
  else if (st && st !== 'open') { l = l.filter((t) => !t.done && t.status.toLowerCase() === st.toLowerCase() && within(t.due, a.range)); word = st.toLowerCase() + ' ' }
  else if (!found || a.range || st) { l = l.filter((t) => !t.done && within(t.due, a.range)); word = 'open ' }
  if (st !== 'done') l = [...l].sort((x, y) => +x.done - +y.done || (x.due ?? 9999) - (y.due ?? 9999))
  if (a.service) word += a.service + ' '
  const tail = (a.nobody ? ' with nobody on ' + (l.length === 1 ? 'it' : 'them') : '') + (a.undated ? ' without a date' : '') + (a.people.length ? ' for ' + and(a.people.map((p) => mineOr(w, p))) : '') + (a.client ? ' for ' + a.client : '') + (a.range ? (st === 'done' ? ' ' : kind === 'task' ? ' due ' : ' dated ') + a.range.label : '')
  const limit = w.allTasks || kind === 'content' ? '' : ' that you can see'
  if (!l.length) return `There are no ${word}${nouns}${tail}${limit}.`
  return listed(`${l.length} ${word}${l.length === 1 ? noun : nouns}${tail}${limit}`, l, (t) => workLine(w, t), 'Tasks') + (found && l.length === 1 && l[0].notes ? '\nNotes: ' + cut(l[0].notes, 400) : '')
}

function loadAnswer(w: World, q: string): string {
  if (/\b(clients?|customers?|brands?)\b/.test(q)) {
    const by = new Map<string, Work[]>()
    for (const t of w.work) if (t.kind === 'task' && !t.done && t.client) by.set(t.client, [...(by.get(t.client) || []), t])
    const l = [...by].sort((x, y) => (/\bleast\b/.test(q) ? x[1].length - y[1].length : y[1].length - x[1].length))
    return listed('Open tasks per client' + (w.allTasks ? '' : ' that you can see'), l, ([c, t]) => row(c, s(t.length, 'open task'), t.some((x) => x.late) && `${t.filter((x) => x.late).length} late`), 'Tasks')
  }
  if (!w.allTasks) return 'I can only see the tasks you are on, so I can’t compare the team.'
  const n = w.team.map((p) => { const l = w.work.filter((t) => t.kind === 'task' && !t.done && t.people.includes(p.name)); return { name: p.name, open: l.length, late: l.filter((t) => t.late).length } })
  n.sort((x, y) => (/\b(free|least|available)\b/.test(q) ? x.open - y.open : y.open - x.open))
  return listed('Open tasks per person', n, (p) => row(p.name, s(p.open, 'open task'), p.late > 0 && `${p.late} late`), 'Tasks › Team load')
}

function meetingAnswer(w: World, a: Ask, found: Meet[] | null): string {
  if (w.meetings === 'failed') return FAILED('the meetings')
  const r = a.range || (found ? undefined : { a: 0, b: 9999, label: 'coming up' })
  let l = (found || w.meetings).filter((m) => within(m.day, r))
  if (a.people.length) l = l.filter((m) => a.people.every((p) => m.people.includes(p)))
  const tail = (a.people.length ? ' with ' + and(a.people.map((p) => mineOr(w, p))) : '') + (r ? ' ' + r.label : '')
  if (!l.length) return `There are no meetings${tail} that you can see.`
  return listed(s(l.length, 'meeting') + tail, l, (m) => row(m.title || 'Untitled', dayText(w, m.day) + ' ' + m.time, and(m.people), found && l.length === 1 && cut(m.agenda)), 'Tasks › Meetings')
}

function leaveAnswer(w: World, a: Ask): string {
  if (w.leave === 'failed') return FAILED('the leave requests')
  const st = a.status === 'open' ? 'Pending' : a.status === 'Approved' || a.status === 'Denied' ? a.status : ''
  const r = a.range || (st ? undefined : { a: 0, b: 9999, label: 'from today on' })
  let l = w.leave.filter((x) => (st ? x.status === st : x.status === 'Approved' || x.status === 'Pending') && (!r || (x.from <= r.b && x.to >= r.a)))
  if (a.people.length) l = l.filter((x) => a.people.includes(x.person))
  l.sort((x, y) => x.from - y.from)
  const own = w.allDays ? '' : ' (I can only see your own leave)'
  const tail = (a.people.length ? ' for ' + and(a.people.map((p) => mineOr(w, p))) : '') + (r ? ' ' + r.label : '')
  if (!l.length) return `There is no ${st.toLowerCase()}${st ? ' ' : ''}leave${tail}${own}.`
  return listed(`${st ? st + ' leave' : 'Leave'}${tail}${own}`, l, (x) => row(x.person, x.type, dayText(w, x.from) + (x.to !== x.from ? ' to ' + dayText(w, x.to) : ''), x.status === 'Pending' ? 'not approved yet' : x.status.toLowerCase()), 'Attendance')
}

function attendanceAnswer(w: World, a: Ask, q: string): string {
  if (w.days === 'failed') return FAILED('the attendance')
  const r = a.range || { a: 0, b: 0, label: 'today' }
  const own = w.allDays ? '' : ' (I can only see your own attendance)'
  if (r.a < -ATT_DAYS) return `I can only look back ${ATT_DAYS} days here. Older days are in Attendance.`
  if (r.a > 0) return 'That day hasn’t happened yet, so there is no attendance. You can ask me who is on leave.'
  let l = w.days.filter((d) => within(d.day, r))
  if (a.people.length) l = l.filter((d) => a.people.includes(d.person))
  const line = (d: Day) => row(d.person, r.a !== r.b && dayText(w, d.day), 'in ' + d.in, d.now ? 'now: ' + d.now.toLowerCase() : 'out ' + d.out, d.worked + ' worked')
  if (r.a === 0 && r.b === 0 && w.allDays && !a.people.length) {
    if (/\b(absent|not (?:in|present|punched|working|logged))\b/.test(q)) {
      const out = w.team.filter((p) => !l.some((d) => d.person === p.name))
      return out.length ? listed(`${s(out.length, 'person', 'people')} not punched in today`, out, (p) => row(p.name, p.role), 'Attendance') : 'Everyone has punched in today.'
    }
    if (/\b(now|currently|right now|working)\b/.test(q)) l = l.filter((d) => d.now)
  }
  const tail = (a.people.length ? ' for ' + and(a.people.map((p) => mineOr(w, p))) : '') + ' ' + r.label
  if (!l.length) return `There are no punches${tail}${own}.`
  return listed(`Attendance${tail}${own}`, l, line, 'Attendance')
}

const card = (c: Contact, lead: boolean) => [
  c.contact && 'Contact: ' + c.contact, c.phone && 'Phone: ' + c.phone, c.email && 'Email: ' + c.email, c.instagram && 'Instagram: ' + c.instagram, c.website && 'Website: ' + c.website, c.location && 'Location: ' + c.location,
  c.services.length && 'Services: ' + c.services.join(', '), c.money !== null && (lead ? 'Budget: ' : 'Monthly fee: ') + rupees(c.money), c.notes && 'Notes: ' + cut(c.notes, 300),
].filter(Boolean).map((x) => '- ' + x).join('\n')

function contactAnswer(w: World, a: Ask, q: string, lead: boolean, only: Contact[] | null = null, about = ''): string {
  const src = lead ? w.leads : w.clients, noun = lead ? 'lead' : 'client', page = lead ? 'Leads' : 'Clients'
  if (src === null) return NO_ACCESS(page.toLowerCase())
  if (src === 'failed') return FAILED('the ' + page.toLowerCase())
  const f = FIELDS.find(([re]) => re.test(q))
  const show = (c: Contact, k: keyof Contact) => { const v = c[k]; return Array.isArray(v) ? v.join(', ') : k === 'money' ? (v === null ? '' : rupees(v as number)) : String(v ?? '') }
  if (a.client) {
    const c = src.find((x) => norm(x.name) === norm(a.client!))
    if (!c) return `${a.client} is not in ${page}.`
    if (f) { const v = show(c, f[1]); const what = f[1] === 'money' ? (lead ? 'budget' : 'monthly fee') : f[2]; return v ? `**${plain(c.name)}**, ${what}: ${v}` : `No ${what} is saved for ${c.name}.` }
    return `**${plain(c.name)}** is ${lead ? 'a lead' : 'a client'}, ${c.status.toLowerCase()}.` + (lead && c.date !== null ? ` Follow up ${dayText(w, c.date)}.` : '') + '\n' + card(c, lead)
  }
  let l = only || src, word = about
  const from = lead && l.find((c) => c.source && has(q, norm(c.source)))
  if (from) { l = l.filter((c) => c.source === from.source); word = 'from ' + from.source }
  const follow = lead && /\bfollow/.test(q)
  if (lead && !follow && a.range) { l = l.filter((c) => within(c.added, a.range)); word += (word ? ', ' : '') + 'added ' + a.range.label }
  if (follow) { const r = a.range || { a: -9999, b: 0, label: 'today or earlier' }; l = l.filter((c) => !['Won', 'Lost'].includes(c.status) && within(c.date, r)); word += (word ? ', ' : '') + 'to follow up ' + r.label }
  if (a.status && a.status !== 'late') {
    const open = a.status === 'open'
    l = l.filter((c) => (open ? (lead ? !['Won', 'Lost'].includes(c.status) : c.status !== 'Ended') : c.status === a.status))
    word = (a.status === 'done' ? 'finished' : a.status.toLowerCase()) + (word ? ', ' + word : '')
  }
  if (!l.length) return word ? `No ${noun}s match: ${word}.` : `There are no ${noun}s.`
  const sum = l.reduce((n, c) => n + (c.money || 0), 0)
  return listed(`${s(l.length, noun)}${word ? ', ' + word : ''}`, l, (c) => row(c.name, c.status, f && !from && f[1] !== 'money' ? show(c, f[1]) || 'no ' + f[2] : c.money !== null && rupees(c.money) + (lead ? '' : ' a month'), lead && c.date !== null && !['Won', 'Lost'].includes(c.status) && 'follow up ' + dayText(w, c.date)), page)
    + (f?.[1] === 'money' ? `\n${lead ? 'Budgets' : 'Monthly fees'} saved for these add up to ${rupees(sum)}.` : '')
}

function teamAnswer(w: World, a: Ask, q: string): string {
  let l = w.team
  if (a.people.length) l = l.filter((p) => a.people.includes(p.name))
  else if (/\binterns?\b/.test(q)) l = l.filter((p) => /intern/i.test(p.role))
  if (!l.length) return 'I can’t find that person in the team list.'
  return listed(s(l.length, 'person', 'people') + (l === w.team ? ' in the team' : ''), l, (p) => row(p.name, p.role), 'Team')
}

function offerAnswer(w: World, a: Ask): string {
  if (w.offers === null) return NO_ACCESS('proposals')
  if (w.offers === 'failed') return FAILED('the proposals')
  const l = w.offers.filter((o) => (!a.client || norm(o.client) === norm(a.client)) && within(o.updated, a.range))
  const tail = (a.client ? ' for ' + a.client : '') + (a.range ? ' last changed ' + a.range.label : '')
  return l.length ? listed(s(l.length, 'proposal') + tail, l, (o) => row(o.client || 'No client name', 'last changed ' + dayText(w, o.updated)), 'Proposals') : `There are no proposals${tail}.`
}

/** One person: what they are on, and whether they are in. */
function personAnswer(w: World, a: Ask, q: string): string {
  const p = a.people[0], role = w.team.find((x) => x.name === p)?.role
  const away = w.leave !== 'failed' && w.leave.find((x) => x.person === p && x.status === 'Approved' && x.from <= 0 && x.to >= 0)
  const d = w.days !== 'failed' && w.days.find((x) => x.person === p && x.day === 0)
  return [role && p !== w.me && `${p} is ${role}.`, away ? 'On leave today.' : d ? `Punched in at ${d.in} today${d.now ? ', now: ' + d.now.toLowerCase() : ', out at ' + d.out}.` : '', /\bwho\b/.test(q) && role ? '' : workAnswer(w, a, null, 'task')].filter(Boolean).join('\n')
}

// ---- Understanding the question ---------------------------------------------------------

/** Answers from the tracker only. `before` is what the last question asked for. */
export function answer(w: World, question: string, before: Ask | null): { text: string; ask: Ask | null } {
  const said = norm(question).replace(/\b(tmrw|tmr|tmw|tomo|2moro|2mrw)\b/g, 'tomorrow').replace(/\b(tdy|2day)\b/g, 'today').replace(/\b(yest|ystd|ysty)\b/g, 'yesterday')
  const stop = (text: string) => ({ text, ask: before })
  if (!said || /^(hi|hello|hey|help|good (morning|afternoon|evening))( there)?$/.test(said) || /\bwhat can you (do|answer)\b/.test(said)) return stop(HELP)
  if (/^(thanks?|thank you|ok|okay|great|nice)( you| so much)?$/.test(said)) return stop('You’re welcome.')
  if (/^(?:please |pls |can you |could you |will you |i want to |i want you to )*(write|create|make|add|delete|remove|assign|change|update|edit|generate|send|book|schedule|mark|move|draft|suggest|translate|approve|reject|deny|cancel)\b/.test(said)) return stop('I can only look things up in the tracker. I can’t write, add or change anything; please do that on its page.')
  if (/\b(salary|salaries|stipends?|expenses?|payroll|profit)\b/.test(said)) return stop('I don’t look at salaries or expenses. The Founder can see them on the Salary and Business pages.')

  const names = [...new Set([...(Array.isArray(w.clients) ? w.clients : []), ...(Array.isArray(w.leads) ? w.leads : [])].map((c) => c.name).concat(w.work.map((t) => t.client)).map((n) => n.trim()).filter(Boolean))]
  const people = [...new Set([w.me, ...w.team.map((p) => p.name), ...(w.meetings === 'failed' ? [] : w.meetings.flatMap((m) => m.people))])].filter(Boolean)
  const nameWords = new Set([...names, ...people].flatMap((n) => norm(n).split(' ')).filter((x) => x.length > 2))
  const titles = new Set([...w.work.map((t) => t.title), ...(w.meetings === 'failed' ? [] : w.meetings.map((m) => m.title))].flatMap((t) => norm(t).split(' ')))

  // Small typing slips: "taks", "clinet", "tomorow".
  const fixable = [...KNOWN, ...nameWords].filter((x) => x.length > 3)
  const q = said.split(' ').map((x) => (x.length < 4 || SKIP.has(x) || KNOWN.has(x) || nameWords.has(x) || titles.has(x) ? x : fixable.find((k) => near(x, k)) || x)).join(' ')

  // Who and which client. Longest names first; then a first name or a word that only one name has.
  let rest = ' ' + q + ' '
  const take = (x: string) => { rest = rest.split(' ' + x + ' ').join('  ') }
  const ask: Ask = { people: [] }
  const find = (list: string[], many: boolean): string[] => {
    const hit: string[] = []
    for (const n of [...list].sort((a, b) => b.length - a.length)) { const k = norm(n); if (k && has(rest, k)) { hit.push(n); take(k); if (!many) return hit } }
    for (const x of rest.split(' ')) {
      if (x.length < 3 || SKIP.has(x) || KNOWN.has(x)) continue
      const m = list.filter((n) => norm(n).split(' ').includes(x))
      if (m.length === 1) { if (!hit.includes(m[0])) hit.push(m[0]); take(x); if (!many) return hit }
    }
    return hit
  }
  // A one-word client name that is also an everyday word ("Studio Work") must not swallow the question: whole names only for those.
  ask.client = find(names, false)[0]
  ask.people = find(people, true)
  const self = q.replace(/\b(show|tell|give|let|get|find) me\b|\b(can|do|should|could|may|did) i (see|know|get|find|ask)\b/g, '')
  if (/\b(i|me|my|mine|myself)\b/.test(self) && !ask.people.includes(w.me)) ask.people.push(w.me)

  ask.range = readRange(w, q)
  // "video tasks": one service. Not when the question is about a client's own website.
  if (/\b(tasks?|works?|jobs?|projects?)\b/.test(q)) {
    ask.service = [...new Set(w.work.filter((t) => t.kind === 'task').map((t) => norm(t.type)))].sort((a, b) => b.length - a.length).find((x) => has(rest, x))
    if (ask.service) take(ask.service)
  }
  ask.nobody = /\b(unassigned|not assigned|nobody|no one)\b/.test(q) || undefined
  ask.undated = /\b(without|no) (a )?(due )?(date|deadline)\b/.test(q) || undefined
  const hitS = STATUS.find(([re]) => re.test(rest))
  ask.status = hitS?.[1]
  // "client" inside "shared with client" and similar is still the topic; the first topic in the list above that is named wins.
  const said2 = rest.split(' ')
  const topics = new Set(said2.map((x) => WORD_TOPIC.get(x)).filter(Boolean) as Topic[])
  ask.topic = TOPICS.map(([t]) => t).find((t) => topics.has(t))
  if (ask.topic === 'offer' && topics.has('lead')) ask.topic = 'lead' // "leads with proposal sent"
  if (!ask.topic && /\bfollow ?ups?\b/.test(q)) ask.topic = 'lead'
  if (!ask.topic && /\b(punched|not in)\b|\b(came|come|reached|arrived)( in)? (late|early|first|last|today|yesterday)\b/.test(q)) ask.topic = 'attendance'
  if (!ask.topic && (ask.nobody || ask.undated)) ask.topic = 'task'
  if (!ask.status && /\bdid\b/.test(q) && (!ask.range || ask.range.b <= 0) && (!ask.topic || ask.topic === 'task')) ask.status = 'done'
  if (ask.topic === 'leave' && /\babsent\b/.test(q) && (!ask.range || ask.range.b <= 0)) ask.topic = 'attendance'
  if (!ask.topic && /\bwho\b.*\boff\b/.test(q)) ask.topic = 'leave'

  // Words left over are looked for in titles, names and notes.
  const left = [...new Set(said2.filter((x) => x && !SKIP.has(x) && !KNOWN.has(x) && !/^\d{1,2}(st|nd|rd|th)?$/.test(x)))]
  let foundC: Contact[] | null = null
  let foundW: Work[] | null = null, foundM: Meet[] | null = null
  const unused: string[] = []
  // A whole title typed out ("status of festive reel edit") beats every other reading of its words.
  const whole = w.work.filter((t) => { const k = norm(t.title); return k.includes(' ') && has(q, k) })
  // "reel", "story"... can be in the title of a task as well as an idea; "ideas" and "copy" mean only those.
  const loose = ask.topic === 'content' && !/\b(ideas?|cop(y|ies)|contents?)\b/.test(rest)
  if (whole.length) { foundW = whole; ask.topic = undefined; ask.client = undefined; ask.people = []; ask.status = undefined; ask.range = undefined }
  else if (left.length) {
    const score = (text: string) => { const t = norm(text).split(' '); const n = (l: string[]) => l.filter((x) => t.some((y) => y === x || (x.length > 3 && y.startsWith(x)))).length; const hit = n(left); return hit && loose ? hit + n(said2.filter((x) => WORD_TOPIC.get(x) === 'content')) : hit }
    const best = <T,>(l: T[], f: (x: T) => string) => { const n = l.map((x) => [x, score(f(x))] as const); const top = Math.max(0, ...n.map((x) => x[1])); return { top, l: n.filter((x) => x[1] === top).map((x) => x[0]) } }
    const inClient = w.work.filter((t) => (!ask.client || norm(t.client) === norm(ask.client)) && (loose || (ask.topic !== 'task' && ask.topic !== 'content') || t.kind === ask.topic))
    let bw = best(inClient, (t) => t.title)
    if (!bw.top) bw = best(inClient, (t) => t.notes)
    const bm = best(w.meetings === 'failed' ? [] : w.meetings, (m) => m.title + ' ' + m.agenda)
    const half = Math.ceil(left.length / 2)
    // "clients in Chennai", "leads for SEO": looked for in their details.
    const src = ask.topic === 'client' ? w.clients : ask.topic === 'lead' ? w.leads : null
    if (Array.isArray(src) && !ask.client) { const l = src.filter((c) => score([c.location, c.source, c.contact, c.notes, ...c.services].join(' ')) === left.length); if (l.length) foundC = l }
    if (ask.topic === 'meeting') { if (bm.top >= half) foundM = bm.l }
    else if (!ask.topic || ask.topic === 'task' || ask.topic === 'content') { if (bw.top >= half && bw.top >= bm.top) foundW = bw.l; else if (!ask.topic && bm.top >= half) foundM = bm.l }
    if (foundW && loose) ask.topic = undefined
    if (!foundW && !foundM && !foundC) unused.push(...left)
  }

  // "and tomorrow?", "what about Ravi?": the last question again with this change.
  if (before && !ask.topic && !foundW && !foundM && !unused.length && /^(and|what about|how about|only|then|also)\b/.test(q)) {
    ask.topic = before.topic
    ask.range ||= before.range
    ask.status ||= before.status
    ask.client ||= before.client
    if (!ask.people.length) ask.people = before.people
  }

  const done = (text: string) => ({ text: (unused.length ? `I couldn’t find “${unused.join(' ')}” in the tracker, so I left it out.\n\n` : '') + text, ask })
  // Nothing in it that the tracker knows: say so instead of guessing.
  if (unused.length && !ask.topic) return stop(`I couldn’t find “${unused.join(' ')}” in the tracker.\n\n${HELP}`)

  if (/\b(busiest|busy|workload|load|most|least|free|available)\b/.test(q) && (!ask.topic || ask.topic === 'task' || ask.topic === 'team' || (ask.topic === 'client' && /\b(most|least|busiest)\b/.test(q))) && !ask.people.length && !ask.client) return done(loadAnswer(w, q))
  if (foundM) return done(meetingAnswer(w, ask, foundM))
  if (foundW && !ask.topic) {
    // A name like this can be on both a task and an idea: show each that has any.
    const kinds = (['task', 'content'] as const).filter((k) => foundW!.some((t) => t.kind === k))
    return done(kinds.map((k) => workAnswer(w, ask, foundW, k)).join('\n\n'))
  }
  switch (ask.topic) {
    case 'task': case 'content': return done(workAnswer(w, ask, foundW, ask.topic))
    case 'meeting': return done(meetingAnswer(w, ask, null))
    case 'leave': return done(leaveAnswer(w, ask))
    case 'attendance': return done(attendanceAnswer(w, ask, q))
    case 'offer': return done(offerAnswer(w, ask))
    case 'team': return done(teamAnswer(w, ask, q))
    case 'lead': return done(contactAnswer(w, ask, q, true, foundC, foundC ? left.join(' ') : ''))
    case 'client': if (!ask.client) return done(contactAnswer(w, ask, q, false, foundC, foundC ? left.join(' ') : ''))
  }
  if (ask.client) {
    const same = (l: World['clients']) => Array.isArray(l) && l.some((c) => norm(c.name) === norm(ask.client!))
    const lead = !same(w.clients) && same(w.leads)
    if (FIELDS.some(([re]) => re.test(q))) return done(contactAnswer(w, ask, q, lead))
    const info = same(w.clients) || lead ? contactAnswer(w, { ...ask }, q, lead) + '\n\n' : ''
    return done(info + workAnswer(w, ask, null, 'task'))
  }
  if (ask.people.length) return done(personAnswer(w, ask, q))
  if (/\b(summary|summari[sz]e|overview|overall)\b/.test(q) && !ask.status) {
    ask.range ||= { a: 0, b: 0, label: 'today' }
    return done([workAnswer(w, { people: [], status: 'late' }, null, 'task'), workAnswer(w, ask, null, 'task'), meetingAnswer(w, ask, null), leaveAnswer(w, ask)].join('\n\n'))
  }
  if (ask.status) return done(workAnswer(w, ask, null, 'task'))
  if (ask.range) return done([workAnswer(w, ask, null, 'task'), meetingAnswer(w, ask, null), leaveAnswer(w, ask)].join('\n\n'))
  return stop(HELP)
}
