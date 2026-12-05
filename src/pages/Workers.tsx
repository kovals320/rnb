import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { supabase, errText, ROLE_LABEL, TEAM_COLORS, type Profile, type Role } from '../lib/supabase'
import { loadTeams, useTeams } from '../lib/teams'
import { useAuth } from '../lib/auth'
import { ActionButton, BottomBar, ErrorBox, Eyebrow, Field, Page, Sheet, Spinner, Title, Toggle, TopBar, initials, inputCls } from '../components/ui'

type Form = { id?: string; display_name: string; email: string; phone: string; role: Role; team_id: string | null; active: boolean; schedulable: boolean; password: string }
const blank: Form = { display_name: '', email: '', phone: '', role: 'worker', team_id: null, active: true, schedulable: true, password: '' }
type TeamForm = { id?: string; name: string; color: string; leader_id: string | null; active: boolean }

export default function Workers() {
  const { profile: me, refresh } = useAuth()
  const [people, setPeople] = useState<Profile[] | null>(null)
  const [tab, setTab] = useState<'active' | 'inactive'>('active')
  const [form, setForm] = useState<Form | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [formError, setFormError] = useState('')
  const [phone, setPhone] = useState('')
  const [phoneSaved, setPhoneSaved] = useState('')
  const teams = useTeams()
  const [teamForm, setTeamForm] = useState<TeamForm | null>(null)
  const teamOf = (id: string | null) => teams.find((t) => t.id === id)

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('rnb_profiles').select('*').order('role').order('display_name')
    if (error) setError(errText(error))
    setPeople((data as Profile[]) ?? [])
  }, [])
  useEffect(() => {
    load()
    supabase.from('rnb_settings').select('value').eq('key', 'report_whatsapp').maybeSingle().then(({ data }) => {
      setPhone(data?.value ?? '')
      setPhoneSaved(data?.value ?? '')
    })
  }, [load])

  const list = (people ?? []).filter((p) => (tab === 'active') === p.active)
  const schedulable = (people ?? []).filter((p) => p.active && p.schedulable).length

  async function save(e: FormEvent) {
    e.preventDefault()
    if (!form) return
    setBusy(true)
    setFormError('')
    try {
      if (form.password && form.password.length < 6) throw new Error('סיסמה חייבת להכיל לפחות 6 תווים')
      if (!form.id) {
        const { data, error } = await supabase.functions.invoke('rnb-admin', {
          body: { action: 'create_user', email: form.email, display_name: form.display_name, phone: form.phone || null, role: form.role, team_id: form.team_id, active: form.active, schedulable: form.schedulable, password: form.password || undefined },
        })
        if (error) throw new Error((await error.context?.json?.().catch(() => null))?.error || error.message)
        if (data?.existing_account && form.password) {
          const { error: pe } = await supabase.functions.invoke('rnb-admin', { body: { action: 'set_password', user_id: data.id, password: form.password } })
          if (pe) throw pe
        }
      } else {
        if (form.id === me?.id && (form.role !== 'admin' || !form.active)) throw new Error('אי אפשר להסיר הרשאת מנהל או להשבית את החשבון שלך')
        const { error } = await supabase.from('rnb_profiles').update({ display_name: form.display_name.trim(), phone: form.phone.trim() || null, role: form.role, team_id: form.team_id, active: form.active, schedulable: form.schedulable }).eq('id', form.id)
        if (error) throw error
        if (form.password) {
          const { error: pe } = await supabase.functions.invoke('rnb-admin', { body: { action: 'set_password', user_id: form.id, password: form.password } })
          if (pe) throw new Error((await pe.context?.json?.().catch(() => null))?.error || pe.message)
        }
      }
      setForm(null)
      load()
      if (form.id === me?.id) refresh()
    } catch (e) {
      setFormError(errText(e))
    }
    setBusy(false)
  }

  // A team's leader gets the team_leader role and that team; a replaced leader goes back to worker.
  async function saveTeam(e: FormEvent) {
    e.preventDefault()
    if (!teamForm || !people) return
    setBusy(true)
    setFormError('')
    try {
      if (!teamForm.name.trim()) throw new Error('חובה לתת שם לצוות')
      const prev = teamForm.id ? teams.find((t) => t.id === teamForm.id) : null
      const newLeader = teamForm.leader_id
      if (newLeader) {
        const other = teams.find((t) => t.leader_id === newLeader && t.id !== teamForm.id)
        if (other) {
          const { error } = await supabase.from('rnb_teams').update({ leader_id: null }).eq('id', other.id)
          if (error) throw error
        }
      }
      const row = { name: teamForm.name.trim(), color: teamForm.color, leader_id: newLeader, active: teamForm.active }
      let tid = teamForm.id
      if (tid) {
        const { error } = await supabase.from('rnb_teams').update(row).eq('id', tid)
        if (error) throw error
      } else {
        const { data, error } = await supabase.from('rnb_teams').insert({ ...row, position: teams.length + 1 }).select('id').single()
        if (error) throw error
        tid = data.id
      }
      const oldLeader = prev?.leader_id
      if (oldLeader && oldLeader !== newLeader) {
        const p = people.find((x) => x.id === oldLeader)
        if (p?.role === 'team_leader') await supabase.from('rnb_profiles').update({ role: 'worker' }).eq('id', oldLeader)
      }
      if (newLeader) {
        const p = people.find((x) => x.id === newLeader)
        const { error } = await supabase.from('rnb_profiles').update({ role: p?.role === 'admin' ? 'admin' : 'team_leader', team_id: tid }).eq('id', newLeader)
        if (error) throw error
      }
      setTeamForm(null)
      await loadTeams(true)
      load()
    } catch (e) {
      setFormError(errText(e))
    }
    setBusy(false)
  }

  async function savePhone(e: FormEvent) {
    e.preventDefault()
    const v = phone.replace(/\D/g, '').replace(/^0/, '972')
    const { error } = await supabase.from('rnb_settings').upsert({ key: 'report_whatsapp', value: v || null })
    if (error) return setError(errText(error))
    setPhone(v)
    setPhoneSaved(v)
  }

  const tabCls = (t: string) => `h-11 px-0.5 text-[15px] ${tab === t ? 'font-bold text-ink border-b-2 border-rose' : 'font-medium text-muted'}`

  return (
    <Page>
      <TopBar />
      <div className="px-[22px] pt-6">
        <Eyebrow>{people ? `${schedulable} זמינים לשיבוץ` : '…'}</Eyebrow>
        <Title>עובדים</Title>
        <div role="tablist" className="mt-4 flex gap-5 border-b border-line">
          <button role="tab" aria-selected={tab === 'active'} className={tabCls('active')} onClick={() => setTab('active')}>
            פעילים
          </button>
          <button role="tab" aria-selected={tab === 'inactive'} className={tabCls('inactive')} onClick={() => setTab('inactive')}>
            לא פעילים
          </button>
        </div>
      </div>
      <div className="px-[22px]">
        <ErrorBox>{error}</ErrorBox>
        {teams.length > 0 && tab === 'active' && people && (
          <section className="pt-4 pb-2">
            <div className="flex items-center justify-between">
              <h2 className="m-0 font-serif text-[20px] font-bold">צוותים</h2>
              <button onClick={() => (setFormError(''), setTeamForm({ name: '', color: TEAM_COLORS.find((c) => !teams.some((t) => t.color === c)) ?? TEAM_COLORS[0], leader_id: null, active: true }))} className="h-10 px-3 text-[14px] font-semibold text-rose">
                + צוות
              </button>
            </div>
            <div className="mt-1 grid grid-cols-1 sm:grid-cols-3 gap-2">
              {teams.map((t) => {
                const leader = people.find((p) => p.id === t.leader_id)
                const n = people.filter((p) => p.active && p.team_id === t.id).length
                return (
                  <button key={t.id} onClick={() => (setFormError(''), setTeamForm({ id: t.id, name: t.name, color: t.color, leader_id: t.leader_id, active: t.active }))} className={`text-right rounded-[14px] border bg-white px-3.5 py-2.5 flex items-center gap-3 ${t.active ? '' : 'opacity-50'}`} style={{ borderColor: t.color }}>
                    <span className="w-3.5 h-3.5 rounded-full shrink-0" style={{ background: t.color }} aria-hidden="true" />
                    <span className="flex-1 min-w-0">
                      <span className="block font-bold" style={{ color: t.color }}>
                        צוות {t.name}
                      </span>
                      <span className="block text-[13px] text-muted">
                        {leader ? `ראש צוות: ${leader.display_name}` : 'אין ראש צוות'} · {n} אנשים
                      </span>
                    </span>
                  </button>
                )
              })}
            </div>
          </section>
        )}
        {!people ? (
          <Spinner />
        ) : list.length === 0 ? (
          <p className="py-12 text-center text-muted">אין עובדים ברשימה הזו</p>
        ) : (
          list.map((p) => {
            const team = teamOf(p.team_id)
            return (
            <button key={p.id} onClick={() => (setFormError(''), setForm({ id: p.id, display_name: p.display_name, email: p.email, phone: p.phone ?? '', role: p.role, team_id: p.team_id, active: p.active, schedulable: p.schedulable, password: '' }))} className="w-full flex items-center gap-3 py-3 border-b border-line-soft last:border-b-0 text-right">
              <span className="w-11 h-11 rounded-full flex items-center justify-center font-serif text-[17px] font-bold shrink-0" style={team ? { background: team.color + '22', color: team.color, boxShadow: `inset 0 0 0 2px ${team.color}` } : { background: '#E9E2D8', color: '#4A3F38' }}>
                {initials(p.display_name)}
              </span>
              <span className="flex-1 min-w-0">
                <span className="block text-[17px] font-bold">{p.display_name}</span>
                <span className="block text-[13px] text-muted truncate text-right" dir="ltr">
                  {p.phone || p.email}
                </span>
                {team && (
                  <span className="block text-[12px] font-semibold" style={{ color: team.color }}>
                    צוות {team.name}
                  </span>
                )}
              </span>
              {p.active && !p.schedulable && <span className="text-[12px] text-muted">לא בשיבוץ</span>}
              {p.role === 'admin' ? (
                <span className="text-[12px] font-bold text-paper bg-ink rounded-full px-2.5 py-[3px]">מנהל</span>
              ) : p.role === 'team_leader' ? (
                <span className="text-[12px] font-bold text-white rounded-full px-2.5 py-[3px]" style={{ background: team?.color ?? '#6B5F57' }}>
                  ראש צוות
                </span>
              ) : (
                <span className="text-[12px] font-semibold text-muted border border-line rounded-full px-2.5 py-[2px]">עובד</span>
              )}
            </button>
            )
          })
        )}

        <form onSubmit={savePhone} className="mt-10 rounded-[18px] border border-line bg-white p-4 flex flex-col gap-2">
          <div className="font-bold">מספר וואטסאפ לקבלת דוחות</div>
          <div className="text-[13px] text-muted">כשאין במכשיר אפשרות לשתף קובץ, הדו״ח יורד והוואטסאפ ייפתח מול המספר הזה.</div>
          <div className="flex gap-2">
            <label className="flex-1">
              <span className="sr-only">מספר וואטסאפ</span>
              <input type="tel" dir="ltr" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="972501234567" className={inputCls + ' text-right'} />
            </label>
            <button type="submit" disabled={phone === phoneSaved} className="h-[52px] px-5 rounded-[14px] bg-ink text-paper font-semibold disabled:opacity-40">
              שמירה
            </button>
          </div>
        </form>
      </div>

      <Sheet open={!!form} onClose={() => setForm(null)} title={form?.id ? 'עריכת עובד' : 'עובד חדש'}>
        {form && (
          <form onSubmit={save} className="flex flex-col gap-3.5">
            <Field label="שם">
              <input required value={form.display_name} onChange={(e) => setForm({ ...form, display_name: e.target.value })} className={inputCls} />
            </Field>
            <Field label="אימייל (לכניסה)">
              <input type="email" required disabled={!!form.id} dir="ltr" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className={inputCls + ' text-right disabled:bg-paper disabled:text-muted'} />
            </Field>
            <Field label="טלפון">
              <input type="tel" dir="ltr" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className={inputCls + ' text-right'} />
            </Field>
            <Field label={form.id ? 'סיסמה חדשה (השאירו ריק כדי לא לשנות)' : 'סיסמה ראשונית (לא חובה עם Gmail)'}>
              <input type="text" autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="לפחות 6 תווים" className={inputCls} />
            </Field>
            {form.role === 'team_leader' ? (
              <div className="rounded-[14px] bg-paper border border-line px-4 py-3 text-[14px]">
                <b>ראש צוות {teamOf(form.team_id)?.name ?? ''}.</b> כדי להחליף ראש צוות, פתחו את הצוות ברשימת הצוותים.
              </div>
            ) : (
              <fieldset className="flex gap-2 border-0 p-0 m-0">
                <legend className="text-[14px] font-semibold mb-1.5">הרשאה</legend>
                {(['worker', 'admin'] as const).map((r) => (
                  <button type="button" key={r} aria-pressed={form.role === r} onClick={() => setForm({ ...form, role: r })} className={`flex-1 h-12 rounded-full border font-semibold ${form.role === r ? 'bg-ink border-ink text-paper' : 'bg-white border-line'}`}>
                    {ROLE_LABEL[r]}
                  </button>
                ))}
              </fieldset>
            )}
            {teams.length > 0 && form.role !== 'team_leader' && (
              <fieldset className="flex flex-wrap gap-2 border-0 p-0 m-0">
                <legend className="text-[14px] font-semibold mb-1.5">צוות קבוע</legend>
                {[...teams, null].map((t) => {
                  const on = (t?.id ?? null) === form.team_id
                  return (
                    <button type="button" key={t?.id ?? 'none'} aria-pressed={on} onClick={() => setForm({ ...form, team_id: t?.id ?? null })} className="h-11 px-4 rounded-full border-2 font-semibold text-[15px]" style={t ? { borderColor: t.color, background: on ? t.color : '#fff', color: on ? '#fff' : t.color } : { borderColor: on ? '#2A2320' : '#E5DDD3', background: on ? '#2A2320' : '#fff', color: on ? '#FBF8F4' : '#2A2320' }}>
                      {t ? `צוות ${t.name}` : 'ללא'}
                    </button>
                  )
                })}
              </fieldset>
            )}
            <div className="border-t border-line-soft">
              <Toggle checked={form.active} onChange={(v) => setForm({ ...form, active: v, schedulable: v ? form.schedulable : false })} label="חשבון פעיל" hint="יכול להיכנס לאפליקציה" />
              <Toggle checked={form.schedulable} onChange={(v) => setForm({ ...form, schedulable: v })} label="זמין לשיבוץ" hint="מופיע ברשימת העובדים בשיבוץ" />
            </div>
            <ErrorBox>{formError}</ErrorBox>
            <button type="submit" disabled={busy} className="h-[56px] rounded-full bg-rose text-white font-bold text-[16px] disabled:opacity-60">
              {busy ? 'שומר…' : form.id ? 'שמירה' : 'הוספת עובד'}
            </button>
            {!form.id && <p className="text-[13px] text-muted -mt-1">אם זה אימייל של Gmail, העובד יכול להיכנס מיד עם ״כניסה עם Google״ וסיסמה לא חובה. אחרת, שלחו לו את האימייל והסיסמה.</p>}
          </form>
        )}
      </Sheet>

      <Sheet open={!!teamForm} onClose={() => setTeamForm(null)} title={teamForm?.id ? 'עריכת צוות' : 'צוות חדש'}>
        {teamForm && people && (
          <form onSubmit={saveTeam} className="flex flex-col gap-4">
            <Field label="שם הצוות">
              <input required value={teamForm.name} onChange={(e) => setTeamForm({ ...teamForm, name: e.target.value })} placeholder="למשל: דימה" className={inputCls} />
            </Field>
            <fieldset className="border-0 p-0 m-0">
              <legend className="text-[14px] font-semibold mb-2">צבע</legend>
              <div className="flex flex-wrap gap-2.5">
                {TEAM_COLORS.map((c) => {
                  const usedBy = teams.find((t) => t.color === c && t.id !== teamForm.id)
                  return (
                    <button type="button" key={c} aria-label={usedBy ? `צבע בשימוש של צוות ${usedBy.name}` : 'צבע'} aria-pressed={teamForm.color === c} onClick={() => setTeamForm({ ...teamForm, color: c })} className={`w-11 h-11 rounded-full flex items-center justify-center ${usedBy ? 'opacity-40' : ''}`} style={{ background: c, boxShadow: teamForm.color === c ? `0 0 0 3px #FBF8F4, 0 0 0 5px ${c}` : undefined }}>
                      {teamForm.color === c && <span className="w-3 h-3 rounded-full bg-white" />}
                    </button>
                  )
                })}
              </div>
            </fieldset>
            <Field label="ראש צוות">
              <select value={teamForm.leader_id ?? ''} onChange={(e) => setTeamForm({ ...teamForm, leader_id: e.target.value || null })} className={inputCls}>
                <option value="">ללא</option>
                {people
                  .filter((p) => p.active && p.role !== 'admin')
                  .map((p) => {
                    const leads = teams.find((t) => t.leader_id === p.id && t.id !== teamForm.id)
                    return (
                      <option key={p.id} value={p.id}>
                        {p.display_name}
                        {leads ? ` (כרגע ראש צוות ${leads.name})` : ''}
                      </option>
                    )
                  })}
              </select>
            </Field>
            {teamForm.id && <Toggle checked={teamForm.active} onChange={(v) => setTeamForm({ ...teamForm, active: v })} label="צוות פעיל" hint="צוות לא פעיל לא מופיע בבחירה בשיבוץ" />}
            <ErrorBox>{formError}</ErrorBox>
            <button type="submit" disabled={busy} className="h-[56px] rounded-full bg-rose text-white font-bold text-[16px] disabled:opacity-60">
              {busy ? 'שומר…' : teamForm.id ? 'שמירה' : 'הוספת צוות'}
            </button>
          </form>
        )}
      </Sheet>

      <BottomBar action={<ActionButton onClick={() => (setFormError(''), setForm({ ...blank }))} label="עובד" />} />
    </Page>
  )
}
