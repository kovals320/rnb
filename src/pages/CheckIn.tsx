import { useEffect, useState } from 'react'
import { supabase, errText } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { longDate, today } from '../lib/dates'
import { BackLink, ErrorBox, Eyebrow, Icon, Page, Spinner, Title } from '../components/ui'

// All scales: 1 = worst, 5 = best (difficulty: 1 = very hard, 5 = very easy).
const GOOD = ['', 'גרוע מאוד', 'לא טוב', 'בינוני', 'טוב', 'מצוין']
const HARD = ['', 'קשה מאוד', 'קשה', 'בינוני', 'קל', 'קל מאוד']

// Daily team-leader check-in. One answer per day, editable until midnight. Only Tal sees the answers.
export default function CheckIn() {
  const { profile } = useAuth()
  const [op, setOp] = useState(0)
  const [social, setSocial] = useState(0)
  const [difficulty, setDifficulty] = useState(0)
  const [logistics, setLogistics] = useState(0)
  const [issues, setIssues] = useState('')
  const isLogistics = profile?.checkin_form === 'logistics'
  const [notes, setNotes] = useState('')
  const [loaded, setLoaded] = useState(false)
  const [saved, setSaved] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const date = today()

  useEffect(() => {
    if (!profile) return
    supabase.from('rnb_checkins').select('op_score,social_score,difficulty,notes,logistics_score,team_issues').eq('leader_id', profile.id).eq('date', date).maybeSingle().then(({ data }) => {
      if (data) {
        setOp(data.op_score ?? 0)
        setSocial(data.social_score ?? 0)
        setLogistics(data.logistics_score ?? 0)
        setIssues(data.team_issues ?? '')
        setDifficulty(data.difficulty ?? 0)
        setNotes(data.notes ?? '')
        // an answer counts only if it matches this person's form
        setSaved(isLogistics ? data.logistics_score != null : data.op_score != null)
      }
      setLoaded(true)
    })
  }, [profile, date, isLogistics])

  async function submit() {
    setBusy(true)
    setError('')
    const { error } = isLogistics
      ? await supabase.rpc('rnb_submit_checkin_logistics', { p_logistics: logistics, p_issues: issues })
      : await supabase.rpc('rnb_submit_checkin', { p_op: op, p_social: social, p_difficulty: difficulty, p_notes: notes })
    setBusy(false)
    if (error) return setError('לא נשמר: ' + errText(error))
    setSaved(true)
  }

  return (
    <Page bottom={false}>
      <div className="px-[22px] pt-5">
        <BackLink to="/" label="לו״ז" />
      </div>
      <div className="px-[22px] pt-4">
        <Eyebrow>{longDate(date)}</Eyebrow>
        <Title>איך היה היום?</Title>
        <p className="text-muted mt-1.5 mb-0">התשובות מגיעות רק לטל. אפשר לעדכן עד חצות.</p>
      </div>
      {!loaded ? (
        <Spinner />
      ) : (
        <div className="px-[22px] pt-5 flex flex-col gap-6 pb-safe">
          {isLogistics ? (
            <>
          <Scale title="איך היום התנהל ברמה הלוגיסטית?" hint="תיאום, ציוד, רכבים, הגעה ללקוחות" labels={GOOD} value={logistics} onChange={(v) => (setLogistics(v), setSaved(false))} />
          <label className="flex flex-col gap-1.5">
            <span className="font-bold text-[17px]">באילו קשיים הצוותים נתקלו?</span>
            <textarea value={issues} onChange={(e) => (setIssues(e.target.value), setSaved(false))} rows={5} placeholder="לפי צוות או באופן כללי (לא חובה)" className="rounded-[14px] border border-line bg-white p-3 text-[16px] resize-y" />
          </label>
            </>
          ) : (
            <>
          <Scale title="איך היה היום תפעולית?" hint="עבודה, ציוד, לוחות זמנים" labels={GOOD} value={op} onChange={(v) => (setOp(v), setSaved(false))} />
          <Scale title="איך היה היום חברתית?" hint="אווירה בצוות, תקשורת, לקוחות" labels={GOOD} value={social} onChange={(v) => (setSocial(v), setSaved(false))} />
          <Scale title="מה הייתה רמת הקושי?" hint="כמה העבודה היום הייתה קשה פיזית ומבחינת עומס" labels={HARD} value={difficulty} onChange={(v) => (setDifficulty(v), setSaved(false))} />
          <label className="flex flex-col gap-1.5">
            <span className="font-bold text-[17px]">הערות</span>
            <textarea value={notes} onChange={(e) => (setNotes(e.target.value), setSaved(false))} rows={4} placeholder="משהו שכדאי שטל ידע? (לא חובה)" className="rounded-[14px] border border-line bg-white p-3 text-[16px] resize-y" />
          </label>
            </>
          )}
          <ErrorBox>{error}</ErrorBox>
          <button onClick={submit} disabled={busy || (isLogistics ? !logistics : !op || !social || !difficulty) || saved} className="h-[56px] rounded-full bg-ink text-paper font-bold text-[16px] flex items-center justify-center gap-2 disabled:opacity-50">
            {saved ? (
              <>
                <Icon name="check" size={18} stroke={2.6} /> נשלח
              </>
            ) : busy ? (
              'שולח…'
            ) : (
              'שליחה'
            )}
          </button>
          {(isLogistics ? !logistics : !op || !social || !difficulty) ? <p className="m-0 -mt-3 text-center text-[13px] text-muted">{isLogistics ? 'צריך לבחור ציון' : 'צריך לבחור ציון בכל שלוש השאלות'}</p> : null}
        </div>
      )}
    </Page>
  )
}

function Scale({ title, hint, labels, value, onChange }: { title: string; hint: string; labels: string[]; value: number; onChange: (v: number) => void }) {
  return (
    <fieldset className="border-0 p-0 m-0">
      <legend className="font-bold text-[17px]">{title}</legend>
      <div className="text-[13px] text-muted">{hint}</div>
      <div className="grid grid-cols-5 gap-2 mt-2.5" role="radiogroup">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} role="radio" aria-checked={value === n} aria-label={`${n} – ${labels[n]}`} onClick={() => onChange(n)} className={`h-14 rounded-[14px] border text-[20px] font-bold ${value === n ? 'bg-ink border-ink text-paper' : 'bg-white border-line'}`}>
            {n}
          </button>
        ))}
      </div>
      <div className="flex justify-between text-[12px] text-muted mt-1.5">
        <span>1 · {labels[1]}</span>
        <span className="font-semibold text-ink">{value ? labels[value] : ''}</span>
        <span>{labels[5]} · 5</span>
      </div>
    </fieldset>
  )
}
