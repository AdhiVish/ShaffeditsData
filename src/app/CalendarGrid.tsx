// The content calendar itself, laid out like the proposal PDF: W1 to W4 columns, five posts each to start.
// With onPick the posts are buttons (owner's editor); without it they are read-only (preview and client page).
import { dayLabel, isPlanned, itemKey, MAX_SLOTS, monthName, monthNos, type CalItem } from '../calendar'
import '../styles/calendar.css'

export function CalendarHeading({ client, months = 3 }: { client: string; months?: number }) {
  return (
    <header className="clc-head">
      <div className="clc-meta"><span>Shaff Edits</span><span>{client}</span></div>
      <h1>Calendar<i>.</i></h1>
      <p className="clc-tag">A steady schedule that keeps your brand in sight.</p>
      <div className="clc-x3"><b>x{months}</b><span>Same weekly plan repeats<br />every week, for {months === 1 ? 'the month' : `all ${months} months`}</span></div>
    </header>
  )
}

/** The owner also sees places that only have a reel date. */
const isFilled = (it: CalItem) => isPlanned(it) || !!it.reel_date

/** The lines inside one post. Reel date is internal, so only the owner's editor shows it. */
function PostBody({ it, owner, changed }: { it: CalItem; owner: boolean; changed?: boolean }) {
  return (
    <>
      <span className="clc-type">{it.content_type}</span>
      {it.title && <span className="clc-title">{it.title}</span>}
      {it.post_date && <span className="clc-date">{dayLabel(it.post_date)}</span>}
      {owner && it.reel_date && <span className="clc-reel">Reel date · {dayLabel(it.reel_date)}</span>}
      {it.caption && <span className="clc-caption">{it.caption}</span>}
      {it.notes && <span className="clc-notes">{it.notes}</span>}
      {isFilled(it) && <span className={'clc-st s' + it.status.charAt(0) + (it.status === 'Posted' ? ' done' : '')}>{it.status}</span>}
      {changed && <span className="clc-dot" title="Not saved yet" />}
    </>
  )
}

export function MonthGrid({ items, month, start, onPick, onAdd, changed }: {
  items: CalItem[]
  month: number
  start: string
  onPick?: (i: CalItem) => void
  onAdd?: (week: number) => void
  changed?: Set<string>
}) {
  const weeks = [1, 2, 3, 4].map((w) => items.filter((i) => i.month_no === month && i.week_no === w && (onPick || isPlanned(i))).sort((a, b) => a.slot - b.slot))
  // Header + the longest week + the "Add post" row, so posts line up across the weeks.
  const rows = 1 + Math.max(1, ...weeks.map((w) => w.length)) + (onAdd ? 1 : 0)
  return (
    <section className="clc-month" aria-label={monthName(start, month)}>
      <h2>{monthName(start, month)}</h2>
      <div className="clc-grid">
        {weeks.map((week, n) => (
          <div className="clc-week" key={n} style={{ gridRow: `span ${rows}` }}>
            <h3>W{n + 1}</h3>
            {week.map((it) => onPick
              ? <button type="button" className="clc-item" key={it.slot} onClick={() => onPick(it)}><PostBody it={it} owner changed={changed?.has(itemKey(it))} />{!isFilled(it) && <span className="clc-empty">Not named yet</span>}</button>
              : <div className="clc-item" key={it.slot}><PostBody it={it} owner={false} /></div>)}
            {!onPick && !week.length && <div className="clc-item"><span className="clc-empty">To be planned</span></div>}
            {onAdd && week.length < MAX_SLOTS && <button type="button" className="clc-add" onClick={() => onAdd(n + 1)}>+ Add post</button>}
          </div>
        ))}
      </div>
    </section>
  )
}

/** One post as a card (week and day views). */
export function PostCard({ it, onPick, changed, label }: { it: CalItem; onPick: (i: CalItem) => void; changed?: boolean; label?: string }) {
  return (
    <button type="button" className="clc-item clc-card" onClick={() => onPick(it)}>
      {label && <span className="clc-when">{label}</span>}
      <PostBody it={it} owner changed={changed} />
      {!isFilled(it) && <span className="clc-empty">Empty. Tap to plan this post.</span>}
    </button>
  )
}

/** What the client sees: every month of the calendar, no controls. */
export function ClientView({ client, start, items, months }: { client: string; start: string; items: CalItem[]; months?: number }) {
  return (
    <div className="clc">
      <CalendarHeading client={client} months={months} />
      {monthNos(months).map((m) => <MonthGrid key={m} items={items} month={m} start={start} />)}
    </div>
  )
}
