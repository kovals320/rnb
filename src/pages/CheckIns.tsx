import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { supabase, errText } from '../lib/supabase'
import { useTeams, NO_TEAM_COLOR } from '../lib/teams'
import { dayName, shortDate } from '../lib/dates'
import { BackLink, ErrorBox, Eyebrow, Icon, Page, Spinner, Title } from '../components/ui'

type C = { id: string; date: string; op_score: number | null; social_score: number | null; difficulty: number | null; logistics_score: number | null; team_issues: string | null; notes: string | null; updated_at: string; leader: { id: string; display_name: string } | null }
const MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר']
const pad = (n: number) => String(n).padStart(2, '0')
const shift = (m: string, by: number) => {
  const [y, mo] = m.split('-').map(Number)
  const d = new Date(y, mo - 1 + by, 1)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`
}

// Tal's view of the team leaders' daily check-ins.
export default function CheckIns() {
  const teams = useTeams()
  const [params, setParams] = useSearchParams()
  const now = new Date()
  const month = params.get('m') || `${now.getFullYear()}-${pad(now.getMonth() + 1)}`
  const [rows, setRows] = useState<C[] | null>(null)
  const [error, setError] = useState('')
  const [y, mo] = month.split('-').map(Number)

  useEffect(() => {
    setRows(null)
    const to = `${month}-${pad(new Date(y, mo, 0).getDate())}`
    supabase
      .from('rnb_checkins')
      .select('id,date,op_score,social_score,difficulty,logistics_score,team_issues,notes,updated_at,leader:rnb_profiles(id,display_name)')
      .gte('date', `${month}-01`)
      .lte('date', to)
      .order('date', { ascending: false })
      .then(({ data, error }) => {
        if (error) setError(errText(error))
        setRows((data as unknown as C[]) ?? [])
      })
  }, [month, y, mo])

  const colorOf = (id?: string) => teams.find((t) => t.leader_id === id)?.color ?? NO_TEAM_COLOR
  const logi = (rows ?? []).filter((r) => r.logistics_score != null)
  const leaders = [...new Map((rows ?? []).filter((r) => r.leader && r.op_score != null).map((r) => [r.leader!.id, r.leader!])).values()]
  const avg = (xs: (number | null)[]) => ((ys) => (ys.length ? (ys.reduce((a, b) => a + b, 0) / ys.length).toFixed(1) : '—'))(xs.filter((x): x is number => x != null))
  const go = (m: string) => setParams({ m }, { replace: true })

  return (
    <Page bottom={false}>
      <div className="px-[22px] pt-5">
        <BackLink to="/" label="לו״ז" />
      </div>
      <div className="px-[22px] pt-4">
        <Eyebrow>ראשי צוותים</Eyebrow>
        <Title>שאלונים יומיים</Title>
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
      <div className="px-[22px] pt-4 pb-10 flex flex-col gap-3">
        <ErrorBox>{error}</ErrorBox>
        {rows === null ? (
          <Spinner />
        ) : rows.length === 0 ? (
          <p className="text-muted text-center py-10">אין תשובות בחודש הזה</p>
        ) : (
          <>
            <div className="rounded-[18px] border border-line bg-white px-4 py-3">
              <div className="grid grid-cols-[1fr_auto_auto_auto_auto] gap-x-4 gap-y-2 items-center text-[14px]">
                <span className="text-muted">ממוצע החודש</span>
                <span className="text-muted text-center">תפעולי</span>
                <span className="text-muted text-center">חברתי</span>
                <span className="text-muted text-center">קושי</span>
                <span className="text-muted text-center">ימים</span>
                {leaders.map((l) => {
                  const mine = rows.filter((r) => r.leader?.id === l.id && r.op_score != null)
                  return (
                    <div key={l.id} className="contents">
                      <span className="font-bold flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-full" style={{ background: colorOf(l.id) }} aria-hidden="true" />
                        {l.display_name}
                      </span>
                      <span className="text-center font-bold tabular-nums">{avg(mine.map((r) => r.op_score))}</span>
                      <span className="text-center font-bold tabular-nums">{avg(mine.map((r) => r.social_score))}</span>
                      <span className="text-center font-bold tabular-nums">{avg(mine.map((r) => r.difficulty))}</span>
                      <span className="text-center tabular-nums">{mine.length}</span>
                    </div>
                  )
                })}
              </div>
              <p className="m-0 mt-2 text-[12px] text-muted">בכל השאלות 5 = הכי טוב<br />תפעולי / חברתי / לוגיסטיקה: 1 גרוע מאוד – 5 מצוין<br />קושי: 1 קשה מאוד – 5 קל מאוד</p>
            </div>
            {logi.length > 0 && (
              <div className="rounded-[18px] border border-line bg-white px-4 py-3 flex items-center justify-between text-[14px]">
                <span className="text-muted">לוגיסטיקה · ממוצע החודש</span>
                <span>
                  <b className="tabular-nums">{avg(logi.map((r) => r.logistics_score))}</b> <span className="text-muted">· {logi.length} ימים</span>
                </span>
              </div>
            )}
            {rows.map((r) => (
              <div key={r.id} className="rounded-[18px] bg-white border border-line px-4 py-3" style={{ borderInlineStartWidth: 4, borderInlineStartColor: colorOf(r.leader?.id) }}>
                <div className="flex items-center justify-between gap-2">
                  <div className="font-bold">{r.leader?.display_name}</div>
                  <div className="text-[13px] text-muted">
                    {dayName(r.date)} · {shortDate(r.date)}
                  </div>
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-1 mt-1.5 text-[15px]">
                  {r.op_score != null && <Score label="תפעולי" v={r.op_score} />}
                  {r.social_score != null && <Score label="חברתי" v={r.social_score} />}
                  {r.logistics_score != null && <Score label="לוגיסטיקה" v={r.logistics_score} />}
                  {r.difficulty != null && <Score label="קושי" v={r.difficulty} />}
                </div>
                {r.team_issues && (
                  <p className="m-0 mt-2 text-[15px] whitespace-pre-wrap">
                    <span className="text-muted">קשיים בצוותים: </span>
                    {r.team_issues}
                  </p>
                )}
                {r.notes && <p className="m-0 mt-2 text-[15px] whitespace-pre-wrap">{r.notes}</p>}
              </div>
            ))}
          </>
        )}
      </div>
    </Page>
  )
}

function Score({ label, v }: { label: string; v: number }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className="text-muted">{label}</span>
      <b className="tabular-nums">{v}</b>
      <span className="flex gap-[3px]" aria-hidden="true">
        {[1, 2, 3, 4, 5].map((n) => (
          <span key={n} className={`w-1.5 h-3 rounded-[2px] ${n <= v ? 'bg-ink' : 'bg-line'}`} />
        ))}
      </span>
    </span>
  )
}
