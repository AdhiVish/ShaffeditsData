// Content: ideation and copywriting entries (saved in this browser for now).
import { useState } from 'react'
import type { ContentEntry } from '../types'
import { ClientInput, CPill, Opts, SavedFlash } from './bits'
import { burstAt, cheer, CSTAT, fmtD, FORMATS, iso, ISTAT, PLAT, TEMPLATE, toast, words } from './lib'
import { useClients, useStore } from './store'

function ContentList() {
  const { ui, set, go, resetFilters, content, setContent, ownerName } = useStore()
  const clients = useClients()
  const isI = ui.cDiv === 'ideation'
  const on = !!(ui.cClient || ui.cStatus || ui.cFormat || ui.cq)
  const ofKind = (k: string) => content.filter((c) => c.kind === k)
  const q = ui.cq.toLowerCase()
  const list = ofKind(ui.cDiv).filter((x) =>
    (!ui.cClient || x.client === ui.cClient) && (!ui.cFormat || x.format === ui.cFormat) && (!ui.cStatus || x.status === ui.cStatus) &&
    (!q || (x.title + x.body + x.client).toLowerCase().includes(q)),
  ).sort((a, b) => ((a.date || '9999') < (b.date || '9999') ? -1 : 1))

  function add() {
    const c: ContentEntry = {
      id: Date.now(), kind: ui.cDiv, title: '', client: ui.cClient || '', format: FORMATS[0], platform: 'Instagram',
      author: ui.viewer === 'Owner' ? ownerName : ui.viewer, date: '', status: isI ? ISTAT[0] : CSTAT[0],
      body: isI ? '' : TEMPLATE[FORMATS[0]], links: [], ideaId: null,
    }
    setContent((l) => [c, ...l])
    set({ editId: c.id }, true)
    window.scrollTo(0, 0)
  }

  return (
    <>
      {(ui.from || on) && (
        <div className="acts" style={{ marginBottom: 12 }}>
          {ui.from && <button className="btn ghost" onClick={() => go(ui.from!, {}, false)}>← Back to overview</button>}
          {on && <button className="btn ghost" onClick={resetFilters}>Clear filters</button>}
        </div>
      )}
      <div className="seg" role="group" aria-label="Content division">
        <button aria-pressed={isI} onClick={() => set({ cDiv: 'ideation', cStatus: '' }, true)}>1 · Ideation <b>{ofKind('ideation').length}</b></button>
        <span className="arrow" aria-hidden="true">→</span>
        <button aria-pressed={!isI} onClick={() => set({ cDiv: 'copy', cStatus: '' }, true)}>2 · Copywriting <b>{ofKind('copy').length}</b></button>
      </div>
      <p className="flow">{isI ? 'Collect and refine ideas for reels, carousels, statics and stories. Finalize an idea to send it to copywriting.' : 'Write the final copy for finalized ideas. Each format opens with its own template.'}</p>
      <div className="filters">
        <button className="btn" onClick={add}>+ New {isI ? 'idea' : 'copy'}</button>
        <input id="cq" type="search" placeholder="Search" value={ui.cq} aria-label="Search content" onChange={(e) => set({ cq: e.target.value })} />
        <select aria-label="Format" value={ui.cFormat} onChange={(e) => set({ cFormat: e.target.value })}><Opts list={FORMATS} all="All formats" /></select>
        <select aria-label="Client" value={ui.cClient} onChange={(e) => set({ cClient: e.target.value })}><Opts list={clients} all="All clients" /></select>
        <select aria-label="Status" value={ui.cStatus} onChange={(e) => set({ cStatus: e.target.value })}><Opts list={isI ? ISTAT : CSTAT} all="Any status" /></select>
      </div>
      <div id="cres"><div className="cards">
        {list.length ? list.map((x) => {
          const past = !!x.date && x.date < iso(0) && !['Sent to client', 'Approved', 'Moved to copywriting'].includes(x.status)
          return (
            <button key={x.id} className="card" onClick={() => { set({ editId: x.id, delArm: false }, true); window.scrollTo(0, 0) }}>
              <div className="top"><span className="sub"><b>{x.format}</b> · {x.platform}</span><CPill s={x.status} /></div>
              <h3>{x.title || 'Untitled entry'}</h3>
              <div className="sub">{x.client} · {x.author} · <span className={'num' + (past ? ' late' : '')}>{fmtD(x.date)}{past ? ' (date passed)' : ''}</span>
                {x.kind === 'ideation' && x.status === 'Finalized' && <span className="tag st3" style={{ marginLeft: 6 }}>Ready for copywriting</span>}
              </div>
              {x.body && <p>{x.body.replace(/\s+/g, ' ').slice(0, 120)}{x.body.length > 120 ? '…' : ''}</p>}
            </button>
          )
        }) : <p className="empty" style={{ color: 'var(--mute-inv)' }}>Nothing here yet. Tap + New {isI ? 'idea' : 'copy'} to add one.</p>}
      </div></div>
    </>
  )
}

function ContentEditor({ c }: { c: ContentEntry }) {
  const { ui, set, content, setContent, setCField, PEOPLE, me, ownerName } = useStore()
  const [link, setLink] = useState('')
  const [copied, setCopied] = useState('')
  const isI = c.kind === 'ideation'
  const byId = (id: number | null) => content.find((x) => x.id === id)
  const copyOf = content.find((x) => x.ideaId === c.id)
  const src = !isI && c.ideaId ? byId(c.ideaId) : undefined
  // People who can be credited: the team, the owner, and whoever is set now.
  const authors = Object.keys(PEOPLE)
  if (me.is_owner && !authors.includes(ownerName)) authors.unshift(ownerName)
  if (c.author && !authors.includes(c.author)) authors.unshift(c.author)

  const open = (id: number) => { set({ editId: id, delArm: false }, true); window.scrollTo(0, 0) }

  function toCopy(btn: HTMLElement) {
    if (copyOf) { set({ cDiv: 'copy', editId: copyOf.id }, true); return }
    const cp: ContentEntry = {
      id: Date.now(), kind: 'copy', title: c.title, client: c.client, format: c.format, platform: c.platform, author: c.author, date: c.date,
      status: CSTAT[0], body: TEMPLATE[c.format] + (c.body ? '\n\n--- Finalized ideas ---\n' + c.body : ''), links: c.links.slice(), ideaId: c.id,
    }
    setContent((l) => [cp, ...l.map((x) => (x.id === c.id ? { ...x, status: 'Moved to copywriting' } : x))])
    set({ cDiv: 'copy', editId: cp.id }, true)
    window.scrollTo(0, 0)
    toast('Moved to copywriting. Over to the writers!')
    burstAt(btn)
  }

  function setFormat(v: string) {
    setCField('format', v)
    // A copy still on its template switches to the new format's template.
    if (c.kind === 'copy' && (!c.body.trim() || Object.values(TEMPLATE).includes(c.body))) setCField('body', TEMPLATE[v])
  }

  function addLink() {
    let v = link.trim()
    if (!v) return
    if (!/^https?:\/\//i.test(v)) v = 'https://' + v
    setCField('links', [...c.links, v])
    setLink('')
  }

  function copyText() {
    const t = (c.title ? c.title + '\n\n' : '') + c.body
    try {
      navigator.clipboard.writeText(t).then(() => { setCopied('Copied'); toast('Copied to clipboard') }, () => setCopied('Copy not allowed here'))
    } catch { setCopied('Copy not allowed here') }
  }

  function del() {
    if (!ui.delArm) { set({ delArm: true }); return }
    setContent((l) => l.filter((x) => x.id !== c.id))
    set({ editId: null, delArm: false })
  }

  const sel = (f: 'format' | 'platform' | 'author' | 'status', list: string[], onChange: (v: string, el: HTMLSelectElement) => void) => (
    <select value={c[f]} onChange={(e) => onChange(e.target.value, e.target)}>{list.map((x) => <option key={x}>{x}</option>)}</select>
  )

  return (
    <>
      <div className="acts" style={{ marginBottom: 10 }}>
        <button className="btn ghost" onClick={() => set({ editId: null, delArm: false }, true)}>← All {isI ? 'ideation' : 'copywriting'}</button>
        <SavedFlash />
      </div>
      <div className="editor">
        {isI && c.status === 'Finalized' && (
          <div className="callout"><div><b>This idea is finalized.</b><div className="sub">Send it to copywriting to write the final copy.</div></div>
            <button className="btn" onClick={(e) => toCopy(e.currentTarget)}>Move to copywriting →</button></div>
        )}
        {isI && c.status === 'Moved to copywriting' && copyOf && (
          <div className="callout"><div><b>Moved to copywriting.</b><div className="sub">Written by {copyOf.author} · {copyOf.status}</div></div>
            <button className="btn" onClick={() => open(copyOf.id)}>Open copy →</button></div>
        )}
        {src && (
          <div className="callout"><div><b>Written from an ideation entry.</b><div className="sub">{src.title || 'Untitled entry'}</div></div>
            <button className="btn ghost" onClick={() => open(src.id)}>View ideation</button></div>
        )}
        <label>Title<input className="ttl" value={c.title} placeholder={isI ? 'e.g. Diwali sale: 5 reel concepts' : 'e.g. Trainer spotlight reel script'} onChange={(e) => setCField('title', e.target.value)} /></label>
        <div className="fields">
          <label>Client<ClientInput value={c.client} clients={useClients()} onChange={(v) => setCField('client', v)} /></label>
          <label>Format{sel('format', FORMATS, setFormat)}</label>
          <label>Platform{sel('platform', PLAT, (v) => setCField('platform', v))}</label>
          <label>{isI ? 'Ideation by' : 'Copy by'}{sel('author', authors, (v) => setCField('author', v))}</label>
          <label>{isI ? 'Target publish date' : 'Publish date'}<input type="date" value={c.date} onChange={(e) => setCField('date', e.target.value)} /></label>
          <label>Status{sel('status', isI ? ISTAT : CSTAT, (v, el) => {
            setCField('status', v)
            toast(cheer(v, c.author))
            if (v === 'Sent to client' || v === 'Finalized') burstAt(el)
          })}</label>
        </div>
        <label>{isI ? 'Ideas, hooks and angles' : 'Final copy'}
          <textarea value={c.body} placeholder={isI ? 'Write ideas, hooks, angles and notes here.' : 'Write the final copy here.'} onChange={(e) => setCField('body', e.target.value)} />
          <span className="sub num" id="wc">{words(c.body)} words</span>
        </label>
        <div className="links"><b style={{ fontSize: 13 }}>Reference links</b>
          {c.links.length ? c.links.map((u, i) => (
            <div className="lk" key={i}><a href={u} target="_blank" rel="noopener noreferrer">{u}</a>
              <button aria-label="Remove link" onClick={() => setCField('links', c.links.filter((_, j) => j !== i))}>Remove</button></div>
          )) : <p className="empty">No links added.</p>}
          <div className="addl">
            <input id="newlink" placeholder="Paste a reference link" aria-label="Reference link" value={link} onChange={(e) => setLink(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addLink() } }} />
            <button className="btn ghost" onClick={addLink}>Add</button>
          </div>
        </div>
        <div className="acts">
          <button className="btn ghost" onClick={copyText}>{copied || 'Copy text'}</button>
          <button className="btn ghost danger" onClick={del}>{ui.delArm ? 'Tap again to delete' : 'Delete entry'}</button>
        </div>
      </div>
    </>
  )
}

export default function Content() {
  const { content, ui } = useStore()
  const c = ui.editId !== null ? content.find((x) => x.id === ui.editId) : undefined
  return c ? <ContentEditor c={c} /> : <ContentList />
}
