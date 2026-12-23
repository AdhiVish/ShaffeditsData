// Tracker subpages and their addresses. The address bar always shows where you are,
// so Back/Forward and reloading work like a normal app.
import type { ContentKind } from '../types'

/** 'clients' is Client calendar: hi@shaffedits.com only (store.tsx sends anyone else to Overview). */
/** 'clientList' is Clients: each client's details and work (Founder and Developer). */
export type Tab = 'overview' | 'tasks' | 'content' | 'leads' | 'clientList' | 'clients' | 'attendance' | 'team' | 'proposals' | 'documents' | 'business'
/** Attendance subpages; 'today' and 'calendars' are for owner accounts only. */
export type AttSub = 'today' | 'calendars' | 'requests' | 'me' | 'leave'
const ATT_PAGES: AttSub[] = ['calendars', 'requests', 'me', 'leave']
export type TeamSub = 'people' | 'approvals' | 'activity'
/** Tasks tab: the client boards, team load, performance (full access) or meetings. */
export type TaskSub = 'list' | 'load' | 'perf' | 'meetings'
/** What a client folder shows: ideas and copy, or that client's tasks. */
export type ClientView = 'content' | 'tasks'
/** Documents (HR letters): dashboard, saved list, settings. */
export type DocSub = 'home' | 'saved' | 'settings'
/** Overview views: Today (default), Planner, Pipeline, Team. */
export type OvTab = 'today' | 'planner' | 'pipeline' | 'team'
export const OV_TABS: OvTab[] = ['today', 'planner', 'pipeline', 'team']

export interface Place {
  tab: Tab
  taskEdit: number | null
  editId: number | null
  cDiv: ContentKind
  teamSub: TeamSub
  attSub: AttSub
  taskSub: TaskSub
  /** Open proposal (Proposals page), or null for the list. */
  propId: number | null
  /** Open client (Clients page), or null for the list. */
  cliId: number | null
  /** Open lead (Leads page), or null for the list. */
  leadId: number | null
  /** Open HR document (Documents page), or null. */
  docId: number | null
  docSub: DocSub
  /** Inside a client folder: their tasks, or their ideas and copy (cDiv). */
  cView: ClientView
  /** Content: the client folder that is open ('' = the client cards, NO_CLIENT = entries without a client). */
  cClient: string
  /** Tasks: the client board that is open ('' = the client logos, NO_CLIENT = work without a client). */
  fClient: string
  ovTab: OvTab
}

/** Content folder for entries that have no client. */
export const NO_CLIENT = '-'

const BASE = import.meta.env.BASE_URL.replace(/\/$/, '')

/** Order of the main sections, used to slide pages left or right. */
export const ORDER: Tab[] = ['overview', 'business', 'tasks', 'content', 'leads', 'clientList', 'clients', 'attendance', 'team', 'proposals', 'documents']

export function pathFor(p: Place): string {
  let s = ''
  if (p.tab === 'overview') s = p.ovTab === 'today' ? '' : 'overview/' + p.ovTab
  else if (p.tab === 'tasks') s = 'tasks' + (p.taskSub === 'meetings' ? '/meetings' : p.taskSub === 'load' ? '/team-load' : p.taskSub === 'perf' ? '/performance' : p.taskEdit !== null ? '/' + p.taskEdit : p.fClient ? '/client/' + encodeURIComponent(p.fClient) : '')
  else if (p.tab === 'content') s = 'content/' + (p.cClient ? 'client/' + encodeURIComponent(p.cClient) + '/' : '') + (p.cClient && p.cView === 'tasks' && p.editId === null ? 'tasks' : p.cDiv === 'copy' ? 'copy' : 'ideas') + (p.editId !== null ? '/' + p.editId : '')
  else if (p.tab === 'business') s = 'business'
  else if (p.tab === 'leads') s = 'leads' + (p.leadId !== null ? '/' + p.leadId : '')
  else if (p.tab === 'clientList') s = 'clients' + (p.cliId !== null ? '/' + p.cliId : '')
  else if (p.tab === 'clients') s = 'client-calendar'
  else if (p.tab === 'attendance') s = 'attendance' + (p.attSub === 'today' ? '' : '/' + p.attSub)
  else if (p.tab === 'team') s = 'team' + (p.teamSub === 'people' ? '' : '/' + p.teamSub)
  else if (p.tab === 'proposals') s = 'proposals' + (p.propId !== null ? '/' + p.propId : '')
  else if (p.tab === 'documents') s = 'documents' + (p.docId !== null ? '/' + p.docId : p.docSub === 'home' ? '' : '/' + p.docSub)
  return BASE + '/' + s
}

export function parsePath(path = window.location.pathname): Place {
  const parts = path.slice(BASE.length).replace(/^\/+|\/+$/g, '').split('/')
  const num = (x?: string) => (x && /^\d+$/.test(x) ? +x : null)
  const place: Place = { tab: 'overview', taskEdit: null, editId: null, cDiv: 'ideation', teamSub: 'people', attSub: 'today', taskSub: 'list', propId: null, cliId: null, leadId: null, docId: null, docSub: 'home', cView: 'content', cClient: '', fClient: '', ovTab: 'today' }
  if (parts[0] === 'overview') place.ovTab = OV_TABS.includes(parts[1] as OvTab) ? (parts[1] as OvTab) : 'today'
  else if (parts[0] === 'tasks') { place.tab = 'tasks'; if (parts[1] === 'meetings') place.taskSub = 'meetings'; else if (parts[1] === 'team-load') place.taskSub = 'load'; else if (parts[1] === 'performance') place.taskSub = 'perf'; else if (parts[1] === 'client' && parts[2]) { try { place.fClient = decodeURIComponent(parts[2]) } catch { /* bad address: the logos */ } } else place.taskEdit = num(parts[1]) }
  else if (parts[0] === 'meetings') { place.tab = 'tasks'; place.taskSub = 'meetings' }
  else if (parts[0] === 'business') place.tab = 'business'
  else if (parts[0] === 'leads') { place.tab = 'leads'; place.leadId = num(parts[1]) }
  else if (parts[0] === 'clients') { place.tab = 'clientList'; place.cliId = num(parts[1]) }
  else if (parts[0] === 'client-calendar' || (parts[0] === 'content' && parts[1] === 'calendar')) place.tab = 'clients' // old address too
  else if (parts[0] === 'content') {
    place.tab = 'content'
    // content/client/<name>/ideas/12: inside one client's folder
    let i = 1
    if (parts[1] === 'client' && parts[2]) { try { place.cClient = decodeURIComponent(parts[2]) } catch { place.cClient = '' } i = 3 }
    if (place.cClient && parts[i] === 'tasks') place.cView = 'tasks' // content/client/<name>/tasks
    place.cDiv = parts[i] === 'copy' ? 'copy' : 'ideation'
    place.editId = num(parts[i + 1])
  } else if (parts[0] === 'attendance') {
    place.tab = 'attendance'
    place.attSub = ATT_PAGES.includes(parts[1] as AttSub) ? (parts[1] as AttSub) : 'today'
  } else if (parts[0] === 'team') {
    place.tab = 'team'
    place.teamSub = parts[1] === 'approvals' || parts[1] === 'activity' ? parts[1] : 'people'
  } else if (parts[0] === 'proposals') {
    place.tab = 'proposals'
    place.propId = num(parts[1])
  } else if (parts[0] === 'documents') {
    place.tab = 'documents'
    place.docId = num(parts[1])
    place.docSub = parts[1] === 'saved' || parts[1] === 'settings' ? parts[1] : 'home'
  }
  return place
}
