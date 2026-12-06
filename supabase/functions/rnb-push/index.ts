// Sends Web Push notifications. Called only from the database (rnb_notify via pg_net) with a shared secret.
import webpush from 'npm:web-push@3.6.7'
import { createClient } from 'npm:@supabase/supabase-js@2'

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
let keys: Record<string, string> | null = null

async function secrets() {
  if (keys) return keys
  const { data } = await db.from('rnb_secrets').select('key,value')
  keys = Object.fromEntries((data ?? []).map((r: { key: string; value: string }) => [r.key, r.value]))
  webpush.setVapidDetails('mailto:dor@kne.org.il', keys.vapid_public, keys.vapid_private)
  return keys
}

Deno.serve(async (req) => {
  const k = await secrets()
  if (!k.push_secret || req.headers.get('x-rnb-secret') !== k.push_secret) return new Response('forbidden', { status: 403 })
  const { users, title, body, url } = await req.json()
  const { data: subs } = await db.from('rnb_push_subs').select('id,endpoint,p256dh,auth').in('user_id', users ?? [])
  const payload = JSON.stringify({ title, body, url })
  let sent = 0
  const gone: string[] = []
  await Promise.all((subs ?? []).map(async (s) => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 3600, urgency: 'high' })
      sent++
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode
      if (code === 404 || code === 410) gone.push(s.id)
      else console.error('push failed', code, (e as Error).message)
    }
  }))
  if (gone.length) await db.from('rnb_push_subs').delete().in('id', gone)
  return Response.json({ sent, removed: gone.length, total: subs?.length ?? 0 })
})
