import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { supabase, errText, type Status } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { addDays, dayLabel, dayName, longDate, today } from '../lib/dates'
import { NO_TEAM_COLOR, useTeams } from '../lib/teams'
import DayRevenue from '../components/DayRevenue'
import PushPrompt from '../components/PushPrompt'
import CheckinNudge from '../components/CheckinNudge'
import { clock, fmtDuration, minutesBetween } from '../lib/duration'
import { ActionButton, BottomBar, ErrorBox, Eyebrow, Icon, Page, Spinner, StatusPill, Title, TopBar } from '../components/ui'

type Row = {
  id: string
  status: Status
  created_at: string
  started_at: string | null
  submitted_at: string | null
  client: { id: string; name: string; address: string | null } | null
  team: { id: string; name: string; color: string } | null
  workers: { worker: { id: string; display_name: string } | null }[]
  tasks: { kind: 'fixed' | 'extra'; done: boolean }[]
}

export default function Schedule() {
  const { isAdmin, isLeader, canSeeRevenue, profile } = useAuth()
  const teams = useTeams()
  const [teamFilter, setTeamFilter] = useState<string>('all')
  const [params, setParams] = useSearchParams()
  const date = params.get('d') || today()
  const [rows, setRows] = useState<Row[] | null>(null)
  const [error, setError] = useState('')
  const dateInput = useRef<HTMLInputElement>(null)

  const load = useCallback(async () => {
    setError('')
    const { data, error } = await supabase
      .from('rnb_assignments')
      .select('id,status,created_at,started_at,submitted_at,client:rnb_clients(id,name,address),team:rnb_teams(id,name,color),workers:rnb_assignment_workers(worker:rnb_profiles(id,display_name)),tasks:rnb_assignment_tasks(kind,done)')
      .eq('date', date)
      .order('created_at')
    if (error) setError(errText(error))
    setRows((data as unknown as Row[]) ?? [])
  }, [date])

  useEffect(() => {
    setRows(null)
    load()
    const f = () => document.visibilityState === 'visible' && load()
    document.addEventListener('visibilitychange', f)
    return () => document.removeEventListener('visibilitychange', f)
  }, [load])

  const go = (d: string) => setParams(d === today() ? {} : { d }, { replace: true })
  const shown = rows?.filter((r) => teamFilter === 'all' || (teamFilter === 'none' ? !r.team : r.team?.id === teamFilter)) ?? null
  const submitted = shown?.filter((r) => r.status === 'submitted').length ?? 0

  return (
    <Page>
      <TopBar />
      <div className="px-[22px] pt-6">
        <Eyebrow>{dayLabel(date) !== dayName(date) ? `${dayLabel(date)} · ${dayName(date)}` : dayName(date)}</Eyebrow>
        <button className="block text-right" onClick={() => dateInput.current?.showPicker?.() ?? dateInput.current?.click()} aria-label="בחירת תאריך">
          <Title>{longDate(date)}</Title>
        </button>
        <input ref={dateInput} type="date" value={date} onChange={(e) => e.target.value && go(e.target.value)} className="sr-only" tabIndex={-1} aria-hidden="true" />
        <div className="flex items-center justify-between mt-3.5 pb-3.5 border-b border-line gap-2">
          <div className="text-[15px] text-muted">
            {shown === null ? '…' : shown.length === 0 ? 'אין שיבוצים' : isAdmin ? `${shown.length} גינות · ${submitted} דוחות הוגשו` : isLeader ? `${shown.length} עבודות · ${submitted} הוגשו` : `${shown.length} עבודות שלך`}
          </div>
          <div className="flex gap-1.5 items-center">
            {date !== today() && (
              <button onClick={() => go(today())} className="h-11 px-3.5 rounded-full border border-line bg-white text-[14px] font-semibold">
                היום
              </button>
            )}
            <button aria-label="יום קודם" onClick={() => go(addDays(date, -1))} className="w-11 h-11 rounded-full border border-line bg-white flex items-center justify-center">
              <Icon name="prev" size={18} />
            </button>
            <button aria-label="יום הבא" onClick={() => go(addDays(date, 1))} className="w-11 h-11 rounded-full border border-line bg-white flex items-center justify-center">
              <Icon name="next" size={18} />
            </button>
          </div>
        </div>
      </div>

      <PushPrompt />
      <CheckinNudge date={date} workedToday={!!rows?.some((r) => r.workers.some((w) => w.worker?.id === profile?.id))} />
      {isAdmin && teams.length > 0 && rows && rows.length > 0 && (
        <div className="px-[22px] pt-3 flex gap-2 overflow-x-auto" role="group" aria-label="סינון לפי צוות">
          {[{ id: 'all', name: 'הכל', color: '' }, ...teams, { id: 'none', name: 'ללא צוות', color: NO_TEAM_COLOR }].map((t) => {
            const on = teamFilter === t.id
            const n = t.id === 'all' ? rows.length : rows.filter((r) => (t.id === 'none' ? !r.team : r.team?.id === t.id)).length
            if (t.id === 'none' && n === 0) return null
            return (
              <button key={t.id} aria-pressed={on} onClick={() => setTeamFilter(t.id)} className={`h-10 px-3.5 rounded-full border text-[14px] whitespace-nowrap flex items-center gap-1.5 ${on ? 'bg-ink border-ink text-paper font-semibold' : 'bg-white border-line'}`}>
                {t.color && <span className="w-2.5 h-2.5 rounded-full" style={{ background: t.color }} />}
                {t.id === 'all' || t.id === 'none' ? t.name : `צוות ${t.name}`} <span className={on ? 'opacity-70' : 'text-muted'}>{n}</span>
              </button>
            )
          })}
        </div>
      )}

      <div className="px-[22px] pt-1.5">
        <ErrorBox>{error}</ErrorBox>
        {shown === null ? (
          <Spinner />
        ) : shown.length === 0 ? (
          <div className="py-16 text-center text-muted flex flex-col items-center gap-3">
            <Icon name="leaf" size={36} stroke={1.4} className="text-stone" />
            {isAdmin ? 'אין עדיין שיבוצים ליום הזה' : `אין לך עבודות ביום הזה, ${profile?.display_name.split(' ')[0]}`}
          </div>
        ) : (
          shown.map((r, i) => {
            const fixed = r.tasks.filter((t) => t.kind === 'fixed')
            const extra = r.tasks.filter((t) => t.kind === 'extra')
            const done = r.tasks.filter((t) => t.done).length
            const names = r.workers.map((w) => w.worker?.display_name.split(' ')[0]).filter(Boolean)
            return (
              <Link key={r.id} to={`/job/${r.id}`} className={`flex gap-3.5 py-4 no-underline text-ink ${i < shown.length - 1 ? 'border-b border-line-soft' : ''}`}>
                <div className="flex gap-2.5 shrink-0 self-stretch">
                  <span className="w-1 rounded-full" style={{ background: r.team?.color ?? NO_TEAM_COLOR, opacity: r.team ? 1 : 0.35 }} aria-hidden="true" />
                  <div className="font-serif text-[26px] font-medium w-[34px]" style={{ color: r.team?.color ?? NO_TEAM_COLOR }}>{String(i + 1).padStart(2, '0')}</div>
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-serif text-[21px] font-bold truncate">{r.client?.name}</div>
                    <StatusPill status={r.status} progress={`${done}/${r.tasks.length}`} />
                  </div>
                  {r.client?.address && <div className="text-[14px] text-muted mt-0.5">{r.client.address}</div>}
                  <div className="text-[13px] mt-2">
                    {r.team && (
                      <span className="font-semibold" style={{ color: r.team.color }}>
                        צוות {r.team.name} ·{' '}
                      </span>
                    )}
                    {names.join(' · ') || <span className="text-muted">לא שובצו עובדים</span>}
                    {extra.length > 0 && <span className="text-rose font-semibold"> · +{extra.length} {extra.length === 1 ? 'משימה נוספת' : 'משימות נוספות'}</span>}
                    {fixed.length === 0 && extra.length === 0 && <span className="text-muted"> · אין משימות</span>}
                    {profile?.role !== 'worker' && r.status === 'submitted' && minutesBetween(r.started_at, r.submitted_at) != null && <span className="text-muted"> · {fmtDuration(minutesBetween(r.started_at, r.submitted_at))}</span>}
                    {r.status !== 'submitted' && r.started_at && <span className="text-sage-dark font-semibold"> · בעבודה מ-{clock(r.started_at)}</span>}
                  </div>
                </div>
              </Link>
            )
          })
        )}
      </div>
      {canSeeRevenue && rows !== null && <DayRevenue date={date} />}
      <BottomBar action={isAdmin ? <ActionButton to={`/assign/new?d=${date}`} label="שיבוץ" /> : undefined} />
    </Page>
  )
}
