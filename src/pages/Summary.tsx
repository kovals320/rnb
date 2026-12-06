import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { supabase, errText } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { ils, netOf } from '../lib/money'
import { downloadFile } from '../lib/files'
import { fmtDuration } from '../lib/duration'
import { BackLink, ErrorBox, Eyebrow, Icon, Page, Spinner, Title } from '../components/ui'

type Row = { team_id: string | null; team_name: string; color: string; jobs_submitted: number; gross: number; net: number; days_with_revenue: number; timed_jobs: number; avg_minutes: number | null }
type Rev = { team_id: string; date: string; amount_gross: number; vat_rate: number }
type Hrs = { team_id: string; date: string; timed_jobs: number; work_minutes: number }

const MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר']
const pad = (n: number) => String(n).padStart(2, '0')
function shift(m: string, by: number) {
  const [y, mo] = m.split('-').map(Number)
  const d = new Date(y, mo - 1 + by, 1)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`
}
function range(m: string) {
  const [y, mo] = m.split('-').map(Number)
  return { from: `${m}-01`, to: `${m}-${pad(new Date(y, mo, 0).getDate())}` }
}

export default function Summary() {
  const { isAdmin, profile } = useAuth()
  const [params, setParams] = useSearchParams()
  const now = new Date()
  const month = params.get('m') || `${now.getFullYear()}-${pad(now.getMonth() + 1)}`
  const [rows, setRows] = useState<Row[] | null>(null)
  const [rev, setRev] = useState<Rev[]>([])
  const [hrs, setHrs] = useState<Hrs[]>([])
  const [error, setError] = useState('')
  const [exporting, setExporting] = useState(false)
  const seesAll = isAdmin || !!profile?.sees_all_revenue

  useEffect(() => {
    setRows(null)
    setError('')
    const { from, to } = range(month)
    Promise.all([
      supabase.rpc('rnb_monthly_summary', { p_from: from, p_to: to }),
      supabase.from('rnb_team_revenue').select('team_id,date,amount_gross,vat_rate').gte('date', from).lte('date', to).order('date'),
      supabase.rpc('rnb_month_team_hours', { p_from: from, p_to: to }),
    ]).then(([s, r, h]) => {
      setHrs(((h.data as Hrs[]) ?? []).map((x) => ({ ...x, work_minutes: Number(x.work_minutes), timed_jobs: Number(x.timed_jobs) })))
      if (s.error) setError(errText(s.error))
      setRows(((s.data as Row[]) ?? []).map((x) => ({ ...x, gross: Number(x.gross), net: Number(x.net), jobs_submitted: Number(x.jobs_submitted) })))
      setRev(((r.data as Rev[]) ?? []).map((x) => ({ ...x, amount_gross: Number(x.amount_gross), vat_rate: Number(x.vat_rate) })))
    })
  }, [month])

  const teamRows = rows?.filter((r) => r.team_id) ?? []
  const noTeam = rows?.find((r) => !r.team_id)
  const total = useMemo(() => teamRows.reduce((a, r) => ({ jobs: a.jobs + r.jobs_submitted, gross: a.gross + r.gross, net: a.net + r.net }), { jobs: 0, gross: 0, net: 0 }), [teamRows])
  const days = useMemo(() => [...new Set([...rev.map((r) => r.date), ...hrs.map((h) => h.date)])].sort(), [rev, hrs])
  const teamMinutes = (id: string | null) => hrs.filter((h) => h.team_id === id).reduce((a, h) => a + h.work_minutes, 0)
  const [y, mo] = month.split('-').map(Number)
  const go = (m: string) => setParams({ m }, { replace: true })

  async function exportExcel() {
    if (!rows) return
    setExporting(true)
    setError('')
    try {
      const { buildSummaryExport } = await import('../lib/summaryExport')
      downloadFile(await buildSummaryExport(month, `${MONTHS[mo - 1]} ${y}`, rows, rev, hrs))
    } catch (e) {
      setError('הייצוא נכשל: ' + errText(e))
    }
    setExporting(false)
  }

  const totalTimed = teamRows.reduce((a, r) => a + r.timed_jobs, 0)
  return (
    <Page bottom={false}>
      <div className="px-[22px] pt-5">
        <BackLink to="/" label="לו״ז" />
      </div>
      <div className="px-[22px] pt-4">
        <Eyebrow>{seesAll ? 'כל הצוותים' : 'הצוות שלך'}</Eyebrow>
        <Title>סיכום חודשי</Title>
        <div className="flex items-center justify-between mt-3.5 pb-3.5 border-b border-line">
          <div className="font-serif text-[24px] font-bold">
            {MONTHS[mo - 1]} {y}
          </div>
          <div className="flex gap-1.5">
            <button aria-label="חודש קודם" onClick={() => go(shift(month, -1))} className="w-11 h-11 rounded-full border border-line bg-white flex items-center justify-center">
              <Icon name="prev" size={18} />
            </button>
            <button aria-label="חודש הבא" onClick={() => go(shift(month, 1))} className="w-11 h-11 rounded-full border border-line bg-white flex items-center justify-center">
              <Icon name="next" size={18} />
            </button>
          </div>
        </div>
      </div>

      <div className="px-[22px] pt-4 flex flex-col gap-3">
        <ErrorBox>{error}</ErrorBox>
        {rows === null ? (
          <Spinner />
        ) : teamRows.length === 0 ? (
          <p className="text-muted text-center py-10">אין נתונים להצגה</p>
        ) : (
          <>
            {teamRows.map((r) => (
              <div key={r.team_id} className="rounded-[18px] bg-white border-2 px-4 py-3.5" style={{ borderColor: r.color }}>
                <div className="flex items-center justify-between">
                  <div className="font-serif text-[21px] font-bold" style={{ color: r.color }}>
                    צוות {r.team_name}
                  </div>
                  <div className="text-[14px] text-muted">{r.jobs_submitted} עבודות הוגשו</div>
                </div>
                <div className="grid grid-cols-3 gap-2 mt-2.5">
                  <Stat label="כולל מע״מ" value={ils(r.gross)} strong />
                  <Stat label="לפני מע״מ" value={ils(r.net)} />
                  <Stat label="ממוצע לעבודה" value={r.jobs_submitted ? ils(r.net / r.jobs_submitted) : '—'} hint="לפני מע״מ" />
                </div>
                <div className="mt-2.5 pt-2.5 border-t border-line-soft text-[14px] flex justify-between">
                  <span className="text-muted">זמן עבודה ממוצע</span>
                  <span><b>{fmtDuration(r.avg_minutes)}</b>{r.timed_jobs > 0 && <span className="text-muted"> · {r.timed_jobs} נמדדו</span>}</span>
                </div>
                <div className="mt-1 text-[14px] flex justify-between">
                  <span className="text-muted">סה״כ שעות עבודה נטו</span>
                  <b>{teamMinutes(r.team_id) ? fmtDuration(teamMinutes(r.team_id)) : '—'}</b>
                </div>
              </div>
            ))}
            {teamRows.length > 1 && (
              <div className="rounded-[18px] bg-ink text-paper px-4 py-3.5">
                <div className="flex items-center justify-between">
                  <div className="font-serif text-[21px] font-bold">סה״כ כל הצוותים</div>
                  <div className="text-[14px] opacity-75">{total.jobs} עבודות הוגשו</div>
                </div>
                <div className="grid grid-cols-3 gap-2 mt-2.5">
                  <Stat dark label="כולל מע״מ" value={ils(total.gross)} strong />
                  <Stat dark label="לפני מע״מ" value={ils(total.net)} />
                  <Stat dark label="ממוצע לעבודה" value={total.jobs ? ils(total.net / total.jobs) : '—'} hint="לפני מע״מ" />
                </div>
                <div className="mt-2.5 pt-2.5 border-t border-white/15 text-[14px] flex justify-between">
                  <span className="opacity-75">זמן עבודה ממוצע</span>
                  <span><b>{fmtDuration(totalTimed ? teamRows.reduce((a, r) => a + (r.avg_minutes ?? 0) * r.timed_jobs, 0) / totalTimed : null)}</b>{totalTimed > 0 && <span className="opacity-75"> · {totalTimed} נמדדו</span>}</span>
                </div>
                <div className="mt-1 text-[14px] flex justify-between">
                  <span className="opacity-75">סה״כ שעות עבודה נטו</span>
                  <b>{hrs.length ? fmtDuration(hrs.reduce((x, h) => x + h.work_minutes, 0)) : '—'}</b>
                </div>
              </div>
            )}
            <button onClick={exportExcel} disabled={exporting} className="h-[52px] rounded-full border border-line bg-white font-bold text-[15px] flex items-center justify-center gap-2 disabled:opacity-60">
              <Icon name="download" size={18} />
              {exporting ? 'מכין את הקובץ…' : 'ייצוא לאקסל עם גרפים'}
            </button>
            {noTeam && noTeam.jobs_submitted > 0 && <p className="m-0 text-[13px] text-muted">עוד {noTeam.jobs_submitted} עבודות שהוגשו בחודש הזה בלי צוות, ולא נספרו באף צוות.</p>}
          </>
        )}
      </div>

      {rows !== null && days.length > 0 && (
        <section className="px-[22px] pt-7 pb-10">
          <h2 className="m-0 font-serif text-[20px] font-bold">לפי ימים</h2>
          <p className="m-0 text-[13px] text-muted">הכנסה כולל מע״מ · מתחת: שעות עבודה נטו (סכום משכי העבודות שהוגשו)</p>
          <div className="mt-2 overflow-x-auto rounded-[14px] border border-line bg-white">
            <table className="w-full text-[14px] border-collapse">
              <thead>
                <tr className="bg-paper">
                  <th className="text-right font-semibold px-3 py-2">תאריך</th>
                  {teamRows.map((t) => (
                    <th key={t.team_id} className="text-left font-bold px-3 py-2 whitespace-nowrap" style={{ color: t.color }}>
                      {t.team_name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {days.map((d) => (
                  <tr key={d} className="border-t border-line-soft">
                    <td className="px-3 py-2 whitespace-nowrap">{`${d.slice(8)}.${d.slice(5, 7)}`}</td>
                    {teamRows.map((t) => {
                      const r = rev.find((x) => x.date === d && x.team_id === t.team_id)
                      const h = hrs.find((x) => x.date === d && x.team_id === t.team_id)
                      return (
                        <td key={t.team_id} className="px-3 py-2 text-left tabular-nums align-top" title={r ? `לפני מע״מ ${ils(netOf(r.amount_gross, r.vat_rate))}` : undefined}>
                          {r ? ils(r.amount_gross) : <span className="text-stone">—</span>}
                          {h && <div className="text-[12px] text-muted whitespace-nowrap">{fmtDuration(h.work_minutes)} · {h.timed_jobs} עב׳</div>}
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </Page>
  )
}

function Stat({ label, value, hint, strong, dark }: { label: string; value: string; hint?: string; strong?: boolean; dark?: boolean }) {
  return (
    <div>
      <div className={`text-[12px] ${dark ? 'opacity-70' : 'text-muted'}`}>{label}</div>
      <div className={`${strong ? 'text-[19px] font-bold' : 'text-[16px] font-semibold'} tabular-nums`}>{value}</div>
      {hint && <div className={`text-[11px] ${dark ? 'opacity-60' : 'text-muted'}`}>{hint}</div>}
    </div>
  )
}
