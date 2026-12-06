import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase, errText } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { useTeams } from '../lib/teams'
import { ils, ils2, netOf } from '../lib/money'
import { fmtDuration } from '../lib/duration'
import { ErrorBox, Icon } from './ui'

type Rev = { team_id: string; amount_gross: number; vat_rate: number }
type DayJobs = { team_id: string; jobs_submitted: number; jobs_total: number; timed_jobs: number; work_minutes: number }

// Daily revenue per team, under the daily schedule.
// Managers enter amounts (including VAT); team leaders see their own team; "sees all" users see every team.
export default function DayRevenue({ date }: { date: string }) {
  const { isAdmin, isLeader, profile } = useAuth()
  const teams = useTeams()
  const [rev, setRev] = useState<Record<string, Rev>>({})
  const [jobs, setJobs] = useState<Record<string, DayJobs>>({})
  const [vat, setVat] = useState(18)
  const [draft, setDraft] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState<Record<string, 'saving' | 'saved' | undefined>>({})
  const [error, setError] = useState('')

  const seesAll = isAdmin || !!profile?.sees_all_revenue
  const visible = teams.filter((t) => (t.active || rev[t.id]) && (seesAll || (isLeader && t.leader_id === profile?.id)))

  const load = useCallback(async () => {
    const [{ data: r }, { data: j }, { data: s }] = await Promise.all([
      supabase.from('rnb_team_revenue').select('team_id,amount_gross,vat_rate').eq('date', date),
      supabase.rpc('rnb_day_team_jobs', { p_date: date }),
      supabase.from('rnb_settings').select('value').eq('key', 'vat_rate').maybeSingle(),
    ])
    const m: Record<string, Rev> = {}
    ;((r as Rev[]) ?? []).forEach((x) => (m[x.team_id] = { ...x, amount_gross: Number(x.amount_gross), vat_rate: Number(x.vat_rate) }))
    setRev(m)
    const jm: Record<string, DayJobs> = {}
    ;((j as DayJobs[]) ?? []).forEach((x) => (jm[x.team_id] = { ...x, work_minutes: Number(x.work_minutes), timed_jobs: Number(x.timed_jobs) }))
    setJobs(jm)
    if (s?.value) setVat(Number(s.value))
    setDraft({})
  }, [date])

  useEffect(() => {
    load()
  }, [load])

  async function save(teamId: string) {
    const raw = draft[teamId]
    if (raw === undefined) return
    const val = raw.replace(/[^\d.]/g, '')
    const current = rev[teamId]?.amount_gross
    if (val === '' && current === undefined) return
    if (val !== '' && Number(val) === current) return
    setError('')
    setSaving((s) => ({ ...s, [teamId]: 'saving' }))
    const { error } =
      val === ''
        ? await supabase.from('rnb_team_revenue').delete().eq('team_id', teamId).eq('date', date)
        : await supabase
            .from('rnb_team_revenue')
            .upsert({ team_id: teamId, date, amount_gross: Number(val), vat_rate: rev[teamId]?.vat_rate ?? vat, entered_by: profile?.id, updated_at: new Date().toISOString() }, { onConflict: 'team_id,date' })
    if (error) {
      setError('הסכום לא נשמר: ' + errText(error))
      setSaving((s) => ({ ...s, [teamId]: undefined }))
      return
    }
    setSaving((s) => ({ ...s, [teamId]: 'saved' }))
    await load()
  }

  if (visible.length === 0) return null
  const total = visible.reduce((a, t) => a + (rev[t.id]?.amount_gross ?? 0), 0)
  const totalMin = visible.reduce((a, t) => a + (jobs[t.id]?.work_minutes ?? 0), 0)
  const totalNet = visible.reduce((a, t) => a + (rev[t.id] ? netOf(rev[t.id].amount_gross, rev[t.id].vat_rate) : 0), 0)

  return (
    <section className="mx-[22px] mt-6 rounded-[18px] border border-line bg-white px-4 pt-3.5 pb-2" aria-label="הכנסות היום">
      <div className="flex items-baseline justify-between">
        <h2 className="m-0 font-serif text-[20px] font-bold">הכנסות ושעות היום</h2>
        <Link to={`/summary?m=${date.slice(0, 7)}`} className="text-[14px] font-semibold text-rose flex items-center gap-1 min-h-10 no-underline">
          סיכום חודשי
          <Icon name="next" size={16} />
        </Link>
      </div>
      {isAdmin && <p className="m-0 text-[13px] text-muted">הזינו סכום כולל מע״מ לכל צוות. נשמר אוטומטית.</p>}
      <div className="mt-1">
        {visible.map((t) => {
          const r = rev[t.id]
          const j = jobs[t.id]
          const shown = draft[t.id] ?? (r ? String(r.amount_gross) : '')
          const g = Number(shown.replace(/[^\d.]/g, '')) || 0
          const net = netOf(g, r?.vat_rate ?? vat)
          return (
            <div key={t.id} className="flex items-center gap-3 py-2.5 border-b border-line-soft last:border-b-0">
              <span className="w-1 self-stretch rounded-full" style={{ background: t.color }} aria-hidden="true" />
              <div className="flex-1 min-w-0">
                <div className="font-bold" style={{ color: t.color }}>
                  צוות {t.name}
                </div>
                <div className="text-[13px] text-muted">{j ? `${j.jobs_submitted} מתוך ${j.jobs_total} עבודות הוגשו` : 'אין עבודות היום'}</div>
                {j && j.timed_jobs > 0 && <div className="text-[13px]">שעות עבודה נטו: <b>{fmtDuration(j.work_minutes)}</b>{j.timed_jobs < j.jobs_submitted && <span className="text-muted"> · {j.timed_jobs} נמדדו</span>}</div>}
              </div>
              {isAdmin ? (
                <div className="w-[132px] shrink-0">
                  <label className="relative block">
                    <span className="sr-only">סכום לצוות {t.name}, כולל מע״מ</span>
                    <input
                      inputMode="decimal"
                      dir="ltr"
                      value={shown}
                      placeholder="0"
                      onChange={(e) => setDraft((d) => ({ ...d, [t.id]: e.target.value }))}
                      onBlur={() => save(t.id)}
                      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
                      className="h-11 w-full rounded-[12px] border border-line bg-paper pl-7 pr-3 text-[16px] font-semibold text-right"
                    />
                    <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted text-[14px]" aria-hidden="true">
                      ₪
                    </span>
                  </label>
                  <div className="text-[12px] text-muted text-left mt-0.5" aria-live="polite">
                    {saving[t.id] === 'saving' ? 'שומר…' : g > 0 ? `לפני מע״מ ${ils2(net)}` : ''}
                  </div>
                </div>
              ) : (
                <div className="text-left shrink-0">
                  <div className="font-bold text-[17px]">{r ? ils(r.amount_gross) : '—'}</div>
                  {r && <div className="text-[12px] text-muted">לפני מע״מ {ils(netOf(r.amount_gross, r.vat_rate))}</div>}
                </div>
              )}
            </div>
          )
        })}
      </div>
      {visible.length > 1 && (
        <div className="flex items-center justify-between pt-2.5 pb-1.5 border-t border-line mt-1">
          <span>
            <span className="font-bold">סה״כ היום</span>
            {totalMin > 0 && <span className="block text-[13px]">שעות נטו: <b>{fmtDuration(totalMin)}</b></span>}
          </span>
          <span className="text-left">
            <span className="font-bold text-[17px]">{ils(total)}</span>
            <span className="block text-[12px] text-muted">לפני מע״מ {ils(totalNet)}</span>
          </span>
        </div>
      )}
      <ErrorBox>{error}</ErrorBox>
    </section>
  )
}
