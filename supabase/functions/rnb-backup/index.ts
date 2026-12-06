// Full data export for the nightly backup script. Auth: x-rnb-backup header == rnb_secrets.backup_secret.
import { createClient } from 'npm:@supabase/supabase-js@2'

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
const TABLES = ['rnb_settings', 'rnb_teams', 'rnb_profiles', 'rnb_clients', 'rnb_client_tasks', 'rnb_assignments', 'rnb_assignment_workers', 'rnb_assignment_tasks', 'rnb_assignment_photos', 'rnb_team_revenue']

async function all(table: string) {
  const out: unknown[] = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from(table).select('*').range(from, from + 999)
    if (error) throw new Error(`${table}: ${error.message}`)
    out.push(...data)
    if (data.length < 1000) return out
  }
}

Deno.serve(async (req) => {
  const { data: s } = await db.from('rnb_secrets').select('value').eq('key', 'backup_secret').maybeSingle()
  if (!s?.value || req.headers.get('x-rnb-backup') !== s.value) return new Response('forbidden', { status: 403 })
  try {
    const tables: Record<string, unknown[]> = {}
    for (const t of TABLES) tables[t] = await all(t)
    // Login accounts of app members only (no password hashes). The "home" project is shared with other apps.
    const ids = new Set((tables.rnb_profiles as { id: string }[]).map((p) => p.id))
    const users: unknown[] = []
    for (let page = 1; ; page++) {
      const { data, error } = await db.auth.admin.listUsers({ page, perPage: 1000 })
      if (error) throw error
      for (const u of data.users) if (ids.has(u.id)) users.push({ id: u.id, email: u.email, created_at: u.created_at, providers: u.app_metadata?.providers ?? [], user_metadata: u.user_metadata })
      if (data.users.length < 1000) break
    }
    const paths = (tables.rnb_assignment_photos as { path: string }[]).map((p) => p.path)
    const photos: { path: string; url: string | null }[] = []
    for (let i = 0; i < paths.length; i += 200) {
      const { data } = await db.storage.from('rnb-photos').createSignedUrls(paths.slice(i, i + 200), 3 * 3600)
      for (const x of data ?? []) photos.push({ path: x.path!, url: x.signedUrl ?? null })
    }
    const counts = Object.fromEntries(Object.entries(tables).map(([k, v]) => [k, v.length]))
    return Response.json({ app: 'Rose&Bloom', version: 1, created_at: new Date().toISOString(), counts, tables, users, photos })
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 500 })
  }
})
