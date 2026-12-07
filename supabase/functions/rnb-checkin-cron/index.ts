// Daily team-leader check-in: 17:00 ask, 19:00 reminder to those who haven't answered (Israel time).
// Called hourly by pg_cron with x-rnb-secret. Skips Fri/Sat, Jewish holidays (Israel) and their eves, Yom HaZikaron, Yom HaAtzma'ut.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { HDate, HebrewCalendar, flags } from 'npm:@hebcal/core@5'

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })

function local(now = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23', weekday: 'short' }).formatToParts(now).map((x) => [x.type, x.value]))
  return { date: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour), weekday: p.weekday as string }
}

function holidays(iso: string) {
  const [y, m, d] = iso.split('-').map(Number)
  return HebrewCalendar.getHolidaysOnDate(new HDate(new Date(y, m - 1, d)), true) ?? []
}
// Returns the reason the day is a rest day / holiday eve, or null for a normal work day.
export function restReason(iso: string): string | null {
  const today = holidays(iso)
  const chag = today.find((e) => e.getFlags() & flags.CHAG)
  if (chag) return chag.render('he')
  const atz = today.find((e) => e.getDesc().startsWith("Yom HaAtzma'ut") || e.getDesc().startsWith('Yom HaZikaron'))
  if (atz) return atz.render('he')
  const [y, m, d] = iso.split('-').map(Number)
  const t = new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10)
  const eve = holidays(t).find((e) => e.getFlags() & flags.CHAG)
  if (eve) return 'ערב ' + eve.render('he')
  return null
}

Deno.serve(async (req) => {
  const { data: s } = await db.from('rnb_secrets').select('value').eq('key', 'push_secret').maybeSingle()
  if (!s?.value || req.headers.get('x-rnb-secret') !== s.value) return new Response('forbidden', { status: 403 })
  const body = await req.json().catch(() => ({}))
  const now = local()
  const date: string = body.date ?? now.date
  const weekday = body.date ? new Date(date + 'T12:00:00Z').toUTCString().slice(0, 3) : now.weekday
  const kind: string | null = body.kind ?? (now.hour === 17 ? 'ask' : now.hour === 19 ? 'remind' : null)
  if (body.check) {
    // Dry run: report what would happen for a list of dates.
    return Response.json((body.check as string[]).map((d) => ({ date: d, rest: restReason(d), weekday: new Date(d + 'T12:00:00Z').toUTCString().slice(0, 3) })))
  }
  if (!kind) return Response.json({ skipped: 'not 17:00/19:00', now })
  let skipped: string | null = null
  if (weekday === 'Fri' || weekday === 'Sat') skipped = 'weekend'
  else skipped = restReason(date)

  const { error: dup } = await db.from('rnb_checkin_sends').insert({ date, kind, sent_to: 0, skipped })
  if (dup) return Response.json({ skipped: 'already sent', date, kind })
  if (skipped) return Response.json({ skipped, date, kind })

  const { data: users, error } = await db.rpc('rnb_checkin_targets', { p_date: date, p_only_missing: kind === 'remind' })
  if (error) return Response.json({ error: error.message }, { status: 500 })
  const ids = (users as string[]) ?? []
  if (ids.length) {
    const title = kind === 'ask' ? 'איך היה היום?' : 'תזכורת: שאלון יומי'
    const text = kind === 'ask' ? 'דקה אחת: דירוג תפעולי, חברתי והערות' : 'עוד לא מילאת את השאלון של היום. אפשר עד חצות.'
    const { error: e2 } = await db.rpc('rnb_notify', { p_users: ids, p_title: title, p_body: text, p_url: '/checkin' })
    if (e2) return Response.json({ error: e2.message }, { status: 500 })
  }
  await db.from('rnb_checkin_sends').update({ sent_to: ids.length }).eq('date', date).eq('kind', kind)
  return Response.json({ date, kind, sent_to: ids.length })
})
