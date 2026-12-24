// Tasks page: client logos → one client's board, with a group per role and a sticky note per task, idea or copy.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { ROLES } from '../supa'
import { byPriority, dur, inFolder, useClientFolders, useItems, useLogos, type Item } from './items'
import { clientKey } from './clientData'
import { nextCode } from './contentCode'
import { ClientDrive } from './Drive'
import { joinNames, ago, CSTAT, fmt, FORMATS, ISTAT, labelColor, labelInk, LABELS, labelText, RM, SERV_NEW, SERV_OLD, STAT, TEMPLATE, toast } from './lib'
import { NO_CLIENT } from './nav'
import { useStore } from './store'

/** Ideas and copy can be picked in the service filter. */
const KINDS = ['Ideation', 'Copywriting']

// ---- the little badge in the corner of a note ----
const ART: Record<string, string> = {
  late: 'M12 10v3l2 2M4 6l3-3M20 6l-3-3M12 6a7 7 0 1 0 0 14 7 7 0 0 0 0-14z',
  Completed: 'M5 13l4 4L19 7', 'Work in progress': 'M12 3a9 9 0 1 1-9 9', 'Needs attention': 'M12 5v9M12 19h0', 'Carried forward': 'M4 12h15M13 6l6 6-6 6',
  'Next in line': 'M6 3h12M6 21h12M7 3c0 7 10 11 10 18M17 3c0 7-10 11-10 18', 'To be uploaded': 'M12 20V5M6 11l6-6 6 6', "Let's drop this": 'M6 6l12 12M18 6L6 18',
  idea: 'M9 18h6M10 21h4M8 14a6 6 0 1 1 8 0c-1 1-1 2-1 2H9s0-1-1-2', todo: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
}
const MOVE: Record<string, string> = {
  late: 'shake', Completed: 'pop', 'Work in progress': 'spin', 'Needs attention': 'shake', 'Carried forward': 'slide', 'Next in line': 'flip',
  'To be uploaded': 'rise', Deliverables: 'stamp', "Let's drop this": 'fade', idea: 'pop', todo: 'pop',
}
function Badge({ x }: { x: Item }) {
  const k = x.late ? 'late' : x.label || (x.kind === 'ideation' ? 'idea' : 'todo')
  return (
    <span className={'tb-fx ' + MOVE[k]} aria-hidden="true"><i>
      {k === 'Deliverables' ? <b>100</b>
        : <svg viewBox="0 0 24 24" width="20" height="20" fill={k === 'todo' ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d={ART[k]} /></svg>}
    </i></span>
  )
}

export function TimeChip({ x }: { x: Item }) {
  if (x.dropped || (x.done && (!x.end || x.total < 6e4))) return null
  return <span className="tb-time">⏱ {x.done ? 'Done in ' : 'Open '}{dur(x.total)}</span>
}

function Note({ x, showClient, onOpen }: { x: Item; showClient?: boolean; onOpen: (x: Item, el: HTMLElement) => void }) {
  const style = (x.label ? { '--bg': labelColor(x.label), '--fg': labelInk(x.label) } : {}) as CSSProperties
  return (
    <button type="button" className={'tb-note' + (x.label ? ' on' : '')} style={style} data-key={x.key} onClick={(e) => onOpen(x, e.currentTarget)}>
      <span className="tb-tags">
        {x.late && <span className="tb-tag dark">OVERDUE</span>}
        {x.label && <span className="tb-tag">{labelText(x.label).toUpperCase()}</span>}
        <span className="tb-tag">{x.type}</span><span className="tb-tag">{x.status}</span>
      </span>
      <span className="tb-who"><b>{joinNames(x.people) || 'Anyone'}</b>{x.roles.join() !== x.people.join() && x.roles[0] && <small>{x.roles.join(' + ')}</small>}</span>
      <span className="tb-ttl">{x.title}</span>
      <span className="tb-due">{showClient ? (x.client || 'No client') + ' · ' : ''}{x.due === null ? 'No date' : 'Due ' + fmt(x.due)}</span>
      <TimeChip x={x} />
      <Badge x={x} />
    </button>
  )
}

// ---- the note flips open into the task, and back when it closes ----
/** The note that was opened, and where the page was scrolled to. Survives the page change. */
let opened: { key: string; y: number } | null = null
const IN = 'cubic-bezier(.55,0,.85,.35)', OUT = 'cubic-bezier(.16,1,.3,1)', P = 'perspective(1200px) '

/** A copy of the note floating above the page (the page itself moves while it changes). */
function floatNote(el: HTMLElement) {
  const r = el.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight
  const left = r.left + (r.width - w) / 2, top = r.top + (r.height - h) / 2
  const box = document.createElement('div')
  box.className = 'tb-float'
  box.setAttribute('aria-hidden', 'true')
  box.style.cssText = `left:${left}px;top:${top}px;width:${w}px;height:${h}px`
  const copy = el.cloneNode(true) as HTMLElement
  copy.style.visibility = ''; copy.tabIndex = -1; copy.removeAttribute('data-key')
  box.append(copy)
  document.body.append(box)
  const k = Math.min((innerWidth - 40) / w, 2.1), x = innerWidth / 2 - (left + w / 2), y = Math.min(innerHeight * 0.45, 360) - (top + h / 2)
  const at = (dx: number, dy: number, s: number, deg: number) => ({ transform: `translate(${dx}px,${dy}px) ${P}scale(${s}) rotateX(${deg}deg)` })
  return { box, home: at(0, 0, 1, 0), mid: at(x, y, k, 90) }
}
function flipOpen(el: HTMLElement) {
  const { box, home, mid } = floatNote(el)
  el.style.visibility = 'hidden'
  const page = document.getElementById('app')
  page?.animate([{ opacity: 1 }, { opacity: 0, offset: 0.5 }, { opacity: 0 }], { duration: 340 })
  box.animate([home, mid], { duration: 340, easing: IN, fill: 'forwards' }).onfinish = () => {
    box.remove()
    page?.animate([{ transform: P + 'scale(.85) rotateX(-90deg)', transformOrigin: '50% 300px', opacity: 0.4 }, { transform: P + 'scale(1) rotateX(0deg)', transformOrigin: '50% 300px', opacity: 1 }], { duration: 420, easing: OUT })
  }
}
function flipClosed(el: HTMLElement) {
  const { box, home, mid } = floatNote(el)
  el.style.visibility = 'hidden'
  const show = () => { box.remove(); el.style.visibility = '' }
  const a = box.animate([mid, home], { duration: 440, easing: OUT, fill: 'both' })
  a.onfinish = show; a.oncancel = show
}

// ---- groups ----
function Group({ role, list, on, toggle, children }: { role: string; list: Item[]; on: boolean; toggle: () => void; children: React.ReactNode }) {
  const open = list.filter((x) => x.open).length, late = list.filter((x) => x.late).length
  const last = Math.max(0, ...list.map((x) => x.last))
  const body = useRef<HTMLDivElement>(null)
  const first = useRef(true)
  useLayoutEffect(() => {
    if (first.current) { first.current = false; return }
    const el = body.current
    if (!on || !el || RM) return
    const a = el.animate([{ height: '0px', opacity: 0, overflow: 'hidden' }, { height: el.offsetHeight + 'px', opacity: 1, overflow: 'hidden' }], { duration: 380, easing: 'cubic-bezier(.2,.8,.2,1)' })
    return () => a.cancel()
  }, [on])
  return (
    <section className={'tb-grp' + (on ? ' on' : '')}>
      <button type="button" className="tb-grp-h" aria-expanded={on} onClick={toggle}>
        <span><b>{role || 'Role not set'}</b>
          <small>{list.length} item{list.length === 1 ? '' : 's'} · {late ? <em>{late} overdue</em> : open + ' open'}{last ? ' · updated ' + ago(last) : ''}</small></span>
        <i aria-hidden="true">›</i>
      </button>
      {on && <div className="tb-body" ref={body}>{children}</div>}
    </section>
  )
}

function Logo({ name, src }: { name: string; src: string }) {
  return <span className="tb-av" aria-hidden="true">{src ? <img src={src} alt="" /> : name.charAt(0).toUpperCase()}</span>
}

export default function Board() {
  const { me, ui, set, go, resetFilters, newTask, assigner, PEOPLE, content, canEditC, createC, ownerName } = useStore()
  const folder = ui.fClient
  const filtering = !!(ui.fService || ui.fPerson || ui.fStatus || ui.fRole || ui.fLabel || ui.cStatus || ui.q)
  // Opened from a number on Overview: show exactly the tasks that were counted there.
  const items = useItems(!folder && ui.from === 'overview' && !KINDS.includes(ui.fService))
  const folders = useClientFolders()
  const { logoOf, setLogo } = useLogos()
  const [busy, setBusy] = useState(false)
  const [shut, setShut] = useState<string[]>([])
  const pickLogo = useRef<HTMLInputElement>(null)
  const label = folder === NO_CLIENT ? 'No client' : folders.find((n) => inFolder({ client: n }, folder)) || folder
  const across = !folder && (filtering || !!ui.from)

  const q = ui.q.trim().toLowerCase()
  const list = items.filter((x) =>
    (!folder || inFolder(x, folder)) && (!ui.fService || x.service === ui.fService || x.type === ui.fService) && (!ui.cStatus || (x.kind !== 'task' && x.status === ui.cStatus)) && (!ui.fRole || x.roles.includes(ui.fRole)) && (!ui.fPerson || x.people.includes(ui.fPerson)) &&
    (!ui.fLabel || x.label === ui.fLabel) && (!q || (x.title + ' ' + x.client + ' ' + x.type + ' ' + x.people.join(' ') + ' ' + x.roles.join(' ')).toLowerCase().includes(q)) &&
    (!ui.fStatus || (ui.fStatus === 'Overdue' ? x.late : ui.fStatus === 'Open' ? !x.done : ui.fStatus === 'Due today' ? !x.done && x.due === 0
      : ui.fStatus === 'Shared this week' ? x.done && !!x.end && Date.now() - x.end < 7 * 864e5 : x.std === ui.fStatus)),
  ).sort(byPriority)

  // Every role shows on a client's board, like the team page; people with their own tasks only see the groups they are in.
  // A task for several roles shows in each of their groups; teammates find it in their own.
  const groupsOf = (x: Item) => (ui.fRole ? [ui.fRole] : !assigner && x.roles.includes(me.role_title) ? [me.role_title] : x.roles)
  const used = [...new Set(list.flatMap(groupsOf))]
  const roles = (assigner && folder && !filtering ? [...ROLES, ...used.filter((r) => !ROLES.includes(r))] : [...ROLES.filter((r) => used.includes(r)), ...used.filter((r) => !ROLES.includes(r))])
  const all = across || filtering || roles.length === 1
  const isOn = (r: string) => (all ? !shut.includes(r) : ui.grp === (r || '-'))
  const toggle = (r: string) => { if (all) setShut((s) => (s.includes(r) ? s.filter((x) => x !== r) : [...s, r])); else set({ grp: ui.grp === (r || '-') ? '' : r || '-' }) }

  function open(x: Item, el: HTMLElement) {
    opened = { key: x.key, y: window.scrollY }
    if (!RM) flipOpen(el)
    if (x.kind === 'task') set({ taskEdit: x.id, delArm: false }, true)
    else set({ tab: 'content', editId: x.id, cDiv: x.kind, cClient: folder || x.client || NO_CLIENT, delArm: false, from: 'tasks' }, true)
    window.scrollTo(0, 0)
  }

  // Back from a task: its group is open, the page is where it was, and the note folds back into place.
  const [back, setBack] = useState(opened)
  useLayoutEffect(() => {
    if (!back) return
    opened = null
    const x = items.find((i) => i.key === back.key)
    if (x && !all && !groupsOf(x).some((r) => ui.grp === (r || '-')) && (!folder || inFolder(x, folder))) { set({ grp: groupsOf(x)[0] || '-' }); return }
    setBack(null)
    window.scrollTo(0, back.y)
    const el = document.querySelector<HTMLElement>('.tb-note[data-key="' + back.key + '"]')
    if (!el) return
    el.scrollIntoView({ block: 'nearest' })
    if (!RM) flipClosed(el)
  }, [back, ui.grp]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => document.querySelectorAll('.tb-float').forEach((x) => { if (!x.getAnimations().length) x.remove() }), [])

  const client = folder === NO_CLIENT ? '' : label
  async function run(f: () => Promise<string>) {
    if (busy) return
    setBusy(true)
    try { opened = { key: await f(), y: window.scrollY } } catch { toast('Could not add it. Check your connection and try again.') } finally { setBusy(false) }
  }
  const addTask = () => run(async () => 't' + (await newTask(client)))
  const addEntry = (kind: 'ideation' | 'copy') => run(async () => {
    const e = await createC({
      kind, title: nextCode(content, client, FORMATS[0]), client, format: FORMATS[0], platform: 'Instagram', author: ui.viewer === 'Owner' ? ownerName : ui.viewer,
      date: '', status: kind === 'copy' ? CSTAT[0] : ISTAT[0], body: kind === 'copy' ? TEMPLATE[FORMATS[0]] : '', links: [], ideaId: null, label: '',
    })
    set({ tab: 'content', editId: e.id, cDiv: kind, cClient: folder, fresh: 'c' + e.id, from: 'tasks' }, true)
    window.scrollTo(0, 0)
    return 'c' + e.id
  })
  async function changeLogo(f: File | undefined) {
    if (!f) return
    try { await setLogo(label, f); toast('Logo saved for the whole team.') }
    catch (e) { toast(/client_logos/.test(String((e as Error)?.message)) ? 'Logos need the database step 26_task_board.sql first.' : 'Could not save that logo. Try a PNG or JPG.') }
  }
  // The status box also shows an idea or copy status picked from Overview or Team.
  const val = (k: 'fService' | 'fRole' | 'fPerson' | 'fStatus') => (k === 'fStatus' && ui.cStatus) || ui[k]
  const pick = (k: 'fService' | 'fRole' | 'fPerson' | 'fStatus', name: string, first: string, opts: string[]) => (
    <select aria-label={name} value={val(k)} className={val(k) ? 'set' : undefined} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => { setShut([]); set({ [k]: e.target.value, ...(k === 'fStatus' ? { cStatus: '' } : {}) }) }}>
      <option value="">{first}</option>{[...new Set([...opts, ...(val(k) ? [val(k)] : [])])].map((o) => <option key={o}>{o}</option>)}
    </select>
  )
  // The keys keep the cursor in the box when typing swaps the client logos for results.
  const search = <input key="q" id="q" type="search" className="tb-q" placeholder={folder ? 'Search ' + label : 'Search all tasks'} aria-label="Search" value={ui.q} onChange={(e) => set({ q: e.target.value })} />

  const board = (
    <>
      <div className={'tb-filters' + (assigner ? '' : ' two')}>
        {pick('fService', 'Service', 'All services', [...SERV_NEW, ...KINDS, ...SERV_OLD])}
        {assigner && pick('fRole', 'Role', 'All roles', ROLES)}
        {assigner && pick('fPerson', 'Person', 'Everyone', [...new Set([...Object.keys(PEOPLE), ...content.map((c) => c.author).filter(Boolean)])])}
        {pick('fStatus', 'Status', 'Any status', ['Open', 'Overdue', 'Due today', ...STAT])}
      </div>
      <div className="tb-pills" role="group" aria-label="Label">
        {LABELS.map((l) => <button key={l.name} type="button" aria-pressed={ui.fLabel === l.name} style={{ background: l.color, color: labelInk(l.name) }} onClick={() => { setShut([]); set({ fLabel: ui.fLabel === l.name ? '' : l.name }) }}>{labelText(l.name)}</button>)}
      </div>
      <div className="tb-grps">
        {roles.map((r) => {
          const mine = list.filter((x) => groupsOf(x).includes(r))
          return (
            <Group key={r || '-'} role={r} list={mine} on={isOn(r)} toggle={() => toggle(r)}>
              {mine.length ? <div className="tb-board">{mine.map((x) => <Note key={x.key} x={x} showClient={!folder} onOpen={open} />)}</div> : <p>No tasks here yet.</p>}
            </Group>
          )
        })}
        {!roles.length && <p className="tb-none">{filtering ? 'Nothing matches these filters.' : 'Nothing here yet. Tap + New task to add one.'}</p>}
      </div>
    </>
  )

  if (folder || across) return (
    <div className="tb">
      <div className="tb-row">
        <button type="button" className="btn ghost" onClick={() => { if (ui.from) go(ui.from, {}, false); else { resetFilters(); window.scrollTo(0, 0) } }}>← {ui.from === 'overview' ? 'Back to overview' : ui.from === 'team' ? 'Back to team' : 'All clients'}</button>
        {filtering && <button type="button" className="btn ghost" onClick={() => { const c = folder; resetFilters(); if (c) set({ fClient: c }) }}>Clear filters</button>}
        {filtering && <span className="tb-n">{list.length} shown</span>}
      </div>
      {folder && <div className="tb-client">
        {canEditC && folder !== NO_CLIENT
          ? <button type="button" className="tb-logo-b" aria-label={(logoOf(label) ? 'Change' : 'Add') + ' logo for ' + label} onClick={() => pickLogo.current?.click()}><Logo name={label} src={logoOf(label)} /><span>{logoOf(label) ? 'Change logo' : 'Add logo'}</span></button>
          : <Logo name={label} src={logoOf(label)} />}
        <h2>{label}</h2>
        <input ref={pickLogo} type="file" accept="image/*" hidden onChange={(e) => { changeLogo(e.target.files?.[0]); e.target.value = '' }} />
      </div>}
      <div key="add" className="tb-row tb-add">
        <button type="button" className="btn" disabled={busy} onClick={addTask}>+ New task</button>
        {canEditC && folder && <><button type="button" className="btn ghost" disabled={busy} onClick={() => addEntry('ideation')}>+ New idea</button><button type="button" className="btn ghost" disabled={busy} onClick={() => addEntry('copy')}>+ New copy</button></>}
        {search}
      </div>
      {board}
      {folder && folder !== NO_CLIENT && <div className="ct-drive"><ClientDrive clientKey={clientKey(label)} clientName={label} canEdit={canEditC} /></div>}
    </div>
  )

  const face = (name: string, text: string) => {
    const n = items.filter((x) => x.open && inFolder(x, name)), late = n.filter((x) => x.late).length
    return (
      <button key={name} type="button" className="tb-face" onClick={() => { set({ fClient: name, grp: '', from: null }, true); window.scrollTo(0, 0) }}>
        <Logo name={text} src={logoOf(text)} /><b>{text}</b><small>{n.length} open{late > 0 && <em> · {late} late</em>}</small>
      </button>
    )
  }
  return (
    <div className="tb">
      <div key="add" className="tb-row tb-add"><button type="button" className="btn" disabled={busy} onClick={addTask}>+ New task</button>{search}</div>
      <div className="tb-faces">
        {folders.map((n) => face(n, n))}
        {items.some((x) => x.open && !x.client.trim()) && face(NO_CLIENT, 'No client')}
      </div>
      {!folders.length && <p className="tb-none">No clients yet. Tap + New task and type a client name to add the first one.</p>}
    </div>
  )
}
