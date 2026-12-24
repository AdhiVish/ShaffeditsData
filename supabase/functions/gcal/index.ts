// Supabase Edge Function "gcal": connects teammates' Google accounts. Writes tasks, meetings
// and approved leave into their Google Calendar, and hands the browser a short-lived Google
// Drive key ("drive_token") so files go straight between the browser and Drive. Deploy: see README "Google Calendar".
// Secrets it needs (Dashboard > Edge Functions > Secrets): GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET,
// and optionally APP_URL (the tracker's address, used for links in events).
// SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase.
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'

const CLIENT_ID = Deno.env.get('GOOGLE_CLIENT_ID') ?? ''
const CLIENT_SECRET = Deno.env.get('GOOGLE_CLIENT_SECRET') ?? ''
const APP_URL = (Deno.env.get('APP_URL') ?? 'http://localhost:5173').replace(/\/$/, '')
const TZ = 'Asia/Kolkata'
const SCOPE = 'openid email https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/drive'
const DRIVE = 'https://www.googleapis.com/auth/drive'
const CAL = 'https://www.googleapis.com/calendar/v3/calendars/primary/events'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const auth = req.headers.get('Authorization') ?? ''
    const url = Deno.env.get('SUPABASE_URL')!
    // As the signed-in person (row level security applies) and as the server (full access).
    const asUser = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } })
    const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
    const { data: { user } } = await asUser.auth.getUser()
    if (!user) return json({ error: 'Not signed in' }, 401)
    if (!CLIENT_ID || !CLIENT_SECRET) return json({ error: 'Google Calendar is not set up on the server yet (missing secrets).' }, 500)

    const body = await req.json().catch(() => ({}))
    switch (body.action) {
      case 'auth_url': return json({ url: authUrl(String(body.redirect_uri), user.email ?? '') })
      case 'connect': return json(await connect(admin, user.id, String(body.code), String(body.redirect_uri)))
      case 'disconnect': return json(await disconnect(admin, user.id))
      case 'sync': return json(await sync(asUser, admin, String(body.source), Number(body.id)))
      case 'drive_token': return json(await driveToken(admin, user.id))
      default: return json({ error: 'Unknown action' }, 400)
    }
  } catch (e) {
    console.error(e)
    return json({ error: String((e as Error)?.message ?? e) }, 500)
  }
})

// ---- Connecting -------------------------------------------------------------------------

function authUrl(redirect: string, email: string) {
  const p = new URLSearchParams({
    client_id: CLIENT_ID, redirect_uri: redirect, response_type: 'code', scope: SCOPE,
    access_type: 'offline', prompt: 'consent', include_granted_scopes: 'true', state: 'gcal', login_hint: email,
  })
  return 'https://accounts.google.com/o/oauth2/v2/auth?' + p
}

async function connect(admin: SupabaseClient, uid: string, code: string, redirect: string) {
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ code, client_id: CLIENT_ID, client_secret: CLIENT_SECRET, redirect_uri: redirect, grant_type: 'authorization_code' }),
  })
  const t = await r.json()
  if (!r.ok) throw new Error('Google said: ' + (t.error_description || t.error || r.status))
  const granted = String(t.scope || '')
  if (!granted.includes('calendar.events') && !granted.split(' ').includes(DRIVE)) throw new Error('No permission was ticked. Try again and allow Calendar and Drive access.')
  if (!t.refresh_token) throw new Error('Google did not give lasting access. Disconnect and try again.')
  let email = ''
  try { email = JSON.parse(atob(String(t.id_token).split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).email || '' } catch { /* ignore */ }
  const { error } = await admin.from('google_tokens').upsert({ user_id: uid, google_email: email, refresh_token: t.refresh_token, connected_at: new Date().toISOString() })
  if (error) throw error
  return { ok: true, email }
}

async function disconnect(admin: SupabaseClient, uid: string) {
  const { data } = await admin.from('google_tokens').select('refresh_token').eq('user_id', uid).maybeSingle()
  if (data?.refresh_token) await fetch('https://oauth2.googleapis.com/revoke?token=' + encodeURIComponent(data.refresh_token), { method: 'POST' }).catch(() => {})
  await admin.from('google_tokens').delete().eq('user_id', uid)
  await admin.from('calendar_events').delete().eq('user_id', uid)
  return { ok: true }
}

/** Google Drive for the browser: a key that lasts about an hour, only for this person's own Google account. */
async function driveToken(admin: SupabaseClient, uid: string) {
  const { data } = await admin.from('google_tokens').select('refresh_token').eq('user_id', uid).maybeSingle()
  if (!data) return { ok: false, reason: 'not_connected' }
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ refresh_token: data.refresh_token, client_id: CLIENT_ID, client_secret: CLIENT_SECRET, grant_type: 'refresh_token' }),
  })
  const t = await r.json()
  if (!r.ok) {
    if (t.error === 'invalid_grant') { await admin.from('google_tokens').delete().eq('user_id', uid); return { ok: false, reason: 'not_connected' } }
    throw new Error('Google said: ' + (t.error_description || t.error || r.status))
  }
  if (!String(t.scope || '').split(' ').includes(DRIVE)) return { ok: false, reason: 'no_drive' }
  return { ok: true, token: t.access_token, expires_in: t.expires_in }
}

/** A fresh access token for someone, or null if they have not connected (or revoked it). */
async function accessToken(admin: SupabaseClient, uid: string): Promise<string | null> {
  const { data } = await admin.from('google_tokens').select('refresh_token').eq('user_id', uid).maybeSingle()
  if (!data) return null
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ refresh_token: data.refresh_token, client_id: CLIENT_ID, client_secret: CLIENT_SECRET, grant_type: 'refresh_token' }),
  })
  const t = await r.json()
  if (!r.ok) {
    if (t.error === 'invalid_grant') await admin.from('google_tokens').delete().eq('user_id', uid) // revoked in Google
    return null
  }
  return t.access_token
}

// ---- Writing events ---------------------------------------------------------------------

async function gcal(token: string, method: string, path: string, body?: unknown) {
  const r = await fetch(CAL + path, { method, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })
  if (r.status === 204 || r.status === 410) return { ok: true, status: r.status, data: null }
  const data = await r.json().catch(() => null)
  return { ok: r.ok, status: r.status, data }
}

/** Create or update one person's event for a task/meeting/leave; remember its id. */
async function upsertEvent(admin: SupabaseClient, source: string, sourceId: number, uid: string, event: Row, query = '') {
  const token = await accessToken(admin, uid)
  if (!token) return { uid, ok: false, reason: 'not_connected' }
  const { data: link } = await admin.from('calendar_events').select('event_id').eq('source', source).eq('source_id', sourceId).eq('user_id', uid).maybeSingle()
  let res = link ? await gcal(token, 'PATCH', '/' + encodeURIComponent(link.event_id) + query, event) : null
  if (!res || res.status === 404) res = await gcal(token, 'POST', query, event)
  if (!res.ok) return { uid, ok: false, reason: 'google_' + res.status, detail: res.data?.error?.message }
  const meet = res.data?.hangoutLink || ''
  await admin.from('calendar_events').upsert({ source, source_id: sourceId, user_id: uid, event_id: res.data.id, meet_link: meet, updated_at: new Date().toISOString() })
  return { uid, ok: true, meet }
}

/** Remove events for this source except for the people in `keep`. */
async function removeEvents(admin: SupabaseClient, source: string, sourceId: number, keep: string[] = []) {
  const { data: rows } = await admin.from('calendar_events').select('user_id, event_id').eq('source', source).eq('source_id', sourceId)
  for (const r of rows ?? []) {
    if (keep.includes(r.user_id)) continue
    const token = await accessToken(admin, r.user_id)
    if (token) await gcal(token, 'DELETE', '/' + encodeURIComponent(r.event_id) + (source === 'meeting' ? '?sendUpdates=all' : ''))
    await admin.from('calendar_events').delete().eq('source', source).eq('source_id', sourceId).eq('user_id', r.user_id)
  }
}

const reminders = (min: number) => (min > 0 ? { useDefault: false, overrides: [{ method: 'popup', minutes: min }] } : { useDefault: false, overrides: [] })

/** yyyy-mm-dd + hh:mm (+ minutes) as a local India time string. */
function at(day: string, time: string, plusMin = 0) {
  const d = new Date(day + 'T' + time.slice(0, 5) + ':00Z')
  d.setUTCMinutes(d.getUTCMinutes() + plusMin)
  return d.toISOString().slice(0, 19)
}

async function sync(asUser: SupabaseClient, admin: SupabaseClient, source: string, id: number) {
  if (!['task', 'meeting', 'leave'].includes(source) || !Number.isFinite(id)) throw new Error('Bad request')
  const table = source === 'task' ? 'tasks' : source === 'meeting' ? 'meetings' : 'leave_requests'
  // Read it as the caller: if they cannot see it, they cannot sync it.
  const { data: row } = await asUser.from(table).select('*').eq('id', id).maybeSingle()
  if (!row) {
    // Deleted (or not theirs). Only clean up if it really no longer exists.
    const { data: still } = await admin.from(table).select('id').eq('id', id).maybeSingle()
    if (!still) await removeEvents(admin, source, id)
    return { ok: true, removed: !still }
  }

  if (source === 'task') {
    const t = row as Row
    // Everyone on the task gets it in their own calendar (28a_shared_tasks.sql adds the others).
    const who: string[] = (t.title || '').trim() ? [...new Set([t.owner_id, ...(t.co_owner_ids ?? [])].filter(Boolean) as string[])] : []
    await removeEvents(admin, 'task', id, who)
    if (!who.length) return { ok: true, results: [] }
    const time = t.due_time || '10:00'
    const event = {
      summary: (t.title || 'Task') + (t.client ? ' · ' + t.client : ''),
      description: [t.notes || '', '', 'Status: ' + t.status, 'Open in Shaff Edits Tracker: ' + APP_URL + '/tasks/' + id].join('\n').trim(),
      start: { dateTime: at(t.due, time), timeZone: TZ },
      end: { dateTime: at(t.due, time, 30), timeZone: TZ },
      reminders: reminders(t.reminder_minutes ?? 30),
      colorId: '10',
      source: { title: 'Shaff Edits Tracker', url: APP_URL + '/tasks/' + id },
    }
    return { ok: true, results: await Promise.all(who.map((uid) => upsertEvent(admin, 'task', id, uid, event))) }
  }

  if (source === 'meeting') {
    const m = row as Row
    // One event on the organiser's calendar; Google invites the attendees (and adds a Meet link).
    const organiser = m.created_by as string
    await removeEvents(admin, 'meeting', id, [organiser])
    const ids = (m.attendees as string[]).filter((x) => x !== organiser)
    const { data: people } = await admin.from('profiles').select('id, email').in('id', ids.length ? ids : ['00000000-0000-0000-0000-000000000000'])
    const event: Row = {
      summary: m.title,
      description: (m.agenda || '') + '\n\nShaff Edits Tracker: ' + APP_URL + '/meetings',
      start: { dateTime: m.starts_at, timeZone: TZ },
      end: { dateTime: m.ends_at, timeZone: TZ },
      attendees: (people ?? []).map((p: Row) => ({ email: p.email })),
      reminders: reminders(m.reminder_minutes ?? 10),
      guestsCanSeeOtherGuests: true,
    }
    if (m.with_meet) event.conferenceData = { createRequest: { requestId: 'shaff-meet-' + id + '-' + Date.now(), conferenceSolutionKey: { type: 'hangoutsMeet' } } }
    else event.conferenceData = null
    const r = await upsertEvent(admin, 'meeting', id, organiser, event, '?sendUpdates=all&conferenceDataVersion=1')
    if (r.ok) await admin.from('meetings').update({ meet_link: r.meet || '' }).eq('id', id)
    return { ok: r.ok, results: [r], meet: r.meet || '' }
  }

  // Leave: an all-day "On leave" block once it is approved.
  const l = row as Row
  if (l.status !== 'Approved') { await removeEvents(admin, 'leave', id); return { ok: true, results: [] } }
  const end = new Date(l.end_date + 'T00:00:00Z'); end.setUTCDate(end.getUTCDate() + 1)
  const event = {
    summary: 'On leave (' + l.leave_type + ')',
    description: l.reason,
    start: { date: l.start_date }, end: { date: end.toISOString().slice(0, 10) },
    transparency: 'opaque', reminders: { useDefault: false, overrides: [] }, colorId: '8',
  }
  return { ok: true, results: [await upsertEvent(admin, 'leave', id, l.user_id, event)] }
}
