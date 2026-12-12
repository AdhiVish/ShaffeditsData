// Public client page: /share#<token>. No sign-in and no editing; shows the saved calendar.
import { useEffect, useState } from 'react'
import { sharedCalendar, type SharedCalendar } from '../calendar'
import { ClientView } from '../app/CalendarGrid'
import { drawCalendarPages, pagesToPdf, savePdf } from '../calendarPdf'
import '../styles/app.css'

export default function Share() {
  const [data, setData] = useState<SharedCalendar | null>()
  const [error, setError] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState('')

  /** Reads the calendar again first, so the PDF always has the latest saved changes. */
  async function download() {
    setBusy(true)
    setFailed('')
    try {
      const d = await sharedCalendar(window.location.hash.slice(1))
      setData(d)
      if (d) savePdf(pagesToPdf(await drawCalendarPages(d)), d.client_name)
    } catch { setFailed('Could not make the PDF. Check your connection and try again.') } finally { setBusy(false) }
  }

  useEffect(() => {
    const robots = document.createElement('meta')
    robots.name = 'robots'
    robots.content = 'noindex'
    document.head.appendChild(robots)
    const load = async () => {
      const token = window.location.hash.slice(1)
      try {
        const d = token ? await sharedCalendar(token) : null
        setData(d)
        setError(false)
        document.title = d ? d.client_name + ' · Content calendar · Shaff Edits' : 'Shaff Edits'
      } catch { setError(true) }
    }
    load()
    // Pick up the team's saved changes without a reload.
    const iv = setInterval(() => { if (!document.hidden) load() }, 30000)
    const wake = () => { if (!document.hidden) load() }
    document.addEventListener('visibilitychange', wake)
    window.addEventListener('hashchange', load)
    return () => { clearInterval(iv); robots.remove(); document.removeEventListener('visibilitychange', wake); window.removeEventListener('hashchange', load) }
  }, [])

  if (data) return (
    <main className="clc-page">
      <div className="clc-download">
        <button className="btn" onClick={download} disabled={busy}>{busy ? 'Preparing PDF…' : 'Download Calendar PDF'}</button>
        {failed && <p role="alert">{failed}</p>}
      </div>
      <ClientView client={data.client_name} start={data.start_month} items={data.items} months={data.months} />
    </main>
  )
  if (data === null) return <main className="clc-page"><p className="clc-msg">This calendar link is not active. Please ask Shaff Edits for a new link.</p></main>
  return <main className="clc-page"><p className="clc-msg">{error ? 'Could not load the calendar. Check your connection; we will keep trying.' : 'Loading…'}</p></main>
}
