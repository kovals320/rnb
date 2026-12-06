import { useEffect, useState } from 'react'
import { supabase, errText } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { longDate, today } from '../lib/dates'
import { BackLink, ErrorBox, Eyebrow, Icon, Page, Spinner, Title } from '../components/ui'

const LABELS = ['', 'קל מאוד', 'קל', 'בינוני', 'קשה', 'קשה מאוד']

// Daily team-leader check-in. One answer per day, editable until midnight. Only Tal sees the answers.
export default function CheckIn() {
  const { profile } = useAuth()
  const [op, setOp] = useState(0)
  const [social, setSocial] = useState(0)
  const [notes, setNotes] = useState('')
  const [loaded, setLoaded] = useState(false)
  const [saved, setSaved] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const date = today()

  useEffect(() => {
    if (!profile) return
    supabase.from('rnb_checkins').select('op_score,social_score,notes').eq('leader_id', profile.id).eq('date', date).maybeSingle().then(({ data }) => {
      if (data) {
        setOp(data.op_score)
        setSocial(data.social_score)
        setNotes(data.notes ?? '')
        setSaved(true)
      }
      setLoaded(true)
    })
  }, [profile, date])

  async function submit() {
    setBusy(true)
    setError('')
    const { error } = await supabase.rpc('rnb_submit_checkin', { p_op: op, p_social: social, p_notes: notes })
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
          <Scale title="קושי תפעולי" hint="עבודה, ציוד, לוחות זמנים" value={op} onChange={(v) => (setOp(v), setSaved(false))} />
          <Scale title="קושי חברתי" hint="אווירה בצוות, תקשורת, לקוחות" value={social} onChange={(v) => (setSocial(v), setSaved(false))} />
          <label className="flex flex-col gap-1.5">
            <span className="font-bold text-[17px]">הערות</span>
            <textarea value={notes} onChange={(e) => (setNotes(e.target.value), setSaved(false))} rows={4} placeholder="משהו שכדאי שטל ידע? (לא חובה)" className="rounded-[14px] border border-line bg-white p-3 text-[16px] resize-y" />
          </label>
          <ErrorBox>{error}</ErrorBox>
          <button onClick={submit} disabled={busy || !op || !social || saved} className="h-[56px] rounded-full bg-ink text-paper font-bold text-[16px] flex items-center justify-center gap-2 disabled:opacity-50">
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
          {!op || !social ? <p className="m-0 -mt-3 text-center text-[13px] text-muted">צריך לבחור ציון בשתי השאלות</p> : null}
        </div>
      )}
    </Page>
  )
}

function Scale({ title, hint, value, onChange }: { title: string; hint: string; value: number; onChange: (v: number) => void }) {
  return (
    <fieldset className="border-0 p-0 m-0">
      <legend className="font-bold text-[17px]">{title}</legend>
      <div className="text-[13px] text-muted">{hint}</div>
      <div className="grid grid-cols-5 gap-2 mt-2.5" role="radiogroup">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} role="radio" aria-checked={value === n} aria-label={`${n} – ${LABELS[n]}`} onClick={() => onChange(n)} className={`h-14 rounded-[14px] border text-[20px] font-bold ${value === n ? 'bg-ink border-ink text-paper' : 'bg-white border-line'}`}>
            {n}
          </button>
        ))}
      </div>
      <div className="flex justify-between text-[12px] text-muted mt-1.5">
        <span>1 · קל מאוד</span>
        <span>{value ? LABELS[value] : ''}</span>
        <span>קשה מאוד · 5</span>
      </div>
    </fieldset>
  )
}
