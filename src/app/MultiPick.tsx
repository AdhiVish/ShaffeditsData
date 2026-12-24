// A box that opens a list where one or more names can be ticked (task roles and people).
import { useEffect, useId, useRef, useState } from 'react'
import { joinNames } from './lib'

export interface PickOption { id: string; name: string; sub: string }

export default function MultiPick({ label, empty, options, on, many, disabled, end, onToggle }: {
  label: string; empty: string; options: PickOption[]; on: string[]; many: boolean; disabled: boolean
  /** Second column on phones: the list opens towards the left. */
  end?: boolean
  onToggle: (id: string) => void
}) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const btn = useRef<HTMLButtonElement>(null)
  const id = useId()
  // The order stays put while the list is open, so names never move under your finger.
  const order = useRef<string[]>([])
  const show = open && !disabled
  useEffect(() => {
    if (!show) return
    const out = (e: Event) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); btn.current?.focus() } }
    document.addEventListener('pointerdown', out)
    document.addEventListener('focusin', out)
    document.addEventListener('keydown', key)
    return () => { document.removeEventListener('pointerdown', out); document.removeEventListener('focusin', out); document.removeEventListener('keydown', key) }
  }, [show])
  const picked = on.map((x) => options.find((o) => o.id === x)?.name || x)
  const list = [...options].sort((a, b) => order.current.indexOf(a.id) - order.current.indexOf(b.id))
  return (
    <div className="mp" ref={box}>
      <span className="mp-k" id={id + 'k'}>{label}</span>
      <button ref={btn} type="button" className="mp-b" disabled={disabled} aria-expanded={show} aria-labelledby={id + 'k ' + id + 'v'} onClick={() => { order.current = options.map((o) => o.id); setOpen(!open) }}>
        <span id={id + 'v'}>{joinNames(picked) || empty}</span>{!disabled && <span aria-hidden="true">▾</span>}
      </button>
      {show && (
        <div className={'mp-l' + (end ? ' end' : '')} role="group" aria-label={label}>
          <p>{many ? 'Tick one or more' : 'One for now. To pick more, run supabase/28a_shared_tasks.sql in Supabase.'}</p>
          {list.map((o) => (
            <button key={o.id} type="button" className="mp-o" aria-pressed={on.includes(o.id)} onClick={() => { onToggle(o.id); if (!many) setOpen(false) }}>
              <i aria-hidden="true">{on.includes(o.id) ? '✓' : ''}</i><span>{o.name}{o.sub && <small>{o.sub}</small>}</span>
            </button>
          ))}
          {!options.length && <p>No approved team members yet.</p>}
          {many && <button type="button" className="mp-done" onClick={() => { setOpen(false); btn.current?.focus() }}>Done</button>}
        </div>
      )}
    </div>
  )
}
