// Supabase Edge Function "push": sends queued rows of public.notifications to every device
// the person turned notifications on for. Called by the database (10_push.sql), not by the app.
// Deploy with "Verify JWT" OFF (the database pings it without a key). It only ever sends rows
// that are already queued and unsent, so a stray call can't send anything new.
// Secret it needs (Dashboard > Edge Functions > Secrets): VAPID_PRIVATE_KEY.
import webpush from 'npm:web-push@3.6.7'
import { createClient } from 'npm:@supabase/supabase-js@2'

const VAPID_PUBLIC = 'BCtig_5emUPXACHgvdyrwVApjNgTyU9ZKI2CmL5oSv3XzVSbO4lqRb-UkJByZDJZUyR8SuwH3ZoRmLyEHzM01lo'
webpush.setVapidDetails('mailto:hi@shaffedits.com', VAPID_PUBLIC, Deno.env.get('VAPID_PRIVATE_KEY') ?? '')

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405)
  const body = await req.json().catch(() => ({})) as { id?: number; sweep?: boolean }

  // Claim the row(s) first (sent_at set atomically), so two calls never send the same one twice.
  let claim = db.from('notifications').update({ sent_at: new Date().toISOString() }).is('sent_at', null)
  if (typeof body.id === 'number') claim = claim.eq('id', body.id)
  else if (body.sweep) claim = claim.gt('created_at', new Date(Date.now() - 86400000).toISOString())
  else return json({ error: 'Nothing to do' }, 400)
  const { data: rows, error } = await claim.select('id, user_id, title, body, url, tag')
  if (error) return json({ error: error.message }, 500)

  let sent = 0
  for (const n of (rows ?? []) as Row[]) {
    const { data: subs } = await db.from('push_subscriptions').select('id, endpoint, p256dh, auth').eq('user_id', n.user_id)
    let ok = 0
    for (const s of (subs ?? []) as Row[]) {
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          JSON.stringify({ title: n.title, body: n.body, url: n.url, tag: n.tag || undefined }),
          { TTL: 60 * 60 * 6, urgency: 'high' },
        )
        ok++
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode
        if (code === 404 || code === 410) await db.from('push_subscriptions').delete().eq('id', s.id) // device unsubscribed / app removed
        else console.error('push failed', code, (e as Error).message)
      }
    }
    await db.from('notifications').update({ devices: ok }).eq('id', n.id)
    sent += ok
  }
  return json({ notifications: rows?.length ?? 0, deliveries: sent })
})
