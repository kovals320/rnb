import { useState } from 'react'
import { errText } from '../lib/supabase'
import { isoDate, today } from '../lib/dates'
import { downloadFile } from '../lib/files'
import { BackLink, ErrorBox, Field, Icon, Page, Title, inputCls } from '../components/ui'

function monthStart(offset = 0) {
  const d = new Date()
  return isoDate(new Date(d.getFullYear(), d.getMonth() + offset, 1))
}
function monthEnd(offset = 0) {
  const d = new Date()
  return isoDate(new Date(d.getFullYear(), d.getMonth() + offset + 1, 0))
}

const PRESETS = [
  { label: 'החודש', from: () => monthStart(0), to: () => monthEnd(0) },
  { label: 'חודש שעבר', from: () => monthStart(-1), to: () => monthEnd(-1) },
  { label: 'מתחילת השנה', from: () => `${new Date().getFullYear()}-01-01`, to: () => today() },
  { label: 'הכל', from: () => '2020-01-01', to: () => monthEnd(12) },
]

export default function Export() {
  const [from, setFrom] = useState(monthStart(0))
  const [to, setTo] = useState(monthEnd(0))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState('')

  async function run() {
    if (from > to) return setError('תאריך ההתחלה אחרי תאריך הסיום')
    setBusy(true)
    setError('')
    setDone('')
    try {
      const { buildExport } = await import('../lib/export')
      const { file, jobs } = await buildExport(from, to)
      downloadFile(file)
      setDone(`הקובץ ירד: ${jobs} עבודות.`)
    } catch (e) {
      setError('הייצוא נכשל: ' + errText(e))
    }
    setBusy(false)
  }

  return (
    <Page bottom={false}>
      <div className="px-[22px] pt-5">
        <BackLink to="/" label="לו״ז" />
      </div>
      <div className="px-[22px] pt-4 flex flex-col gap-5">
        <Title>ייצוא לאקסל</Title>
        <p className="m-0 text-muted text-[15px]">קובץ אחד עם ארבעה גיליונות: כל העבודות בתקופה, סיכום לפי צוות כולל הכנסות, הכנסות יומיות, ורשימת הלקוחות.</p>
        <div className="flex flex-wrap gap-2" role="group" aria-label="תקופה">
          {PRESETS.map((p) => {
            const on = p.from() === from && p.to() === to
            return (
              <button key={p.label} aria-pressed={on} onClick={() => (setFrom(p.from()), setTo(p.to()))} className={`h-11 px-4 rounded-full border text-[15px] ${on ? 'bg-ink border-ink text-paper font-semibold' : 'bg-white border-line'}`}>
                {p.label}
              </button>
            )
          })}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="מתאריך">
            <input type="date" value={from} onChange={(e) => e.target.value && setFrom(e.target.value)} className={inputCls} />
          </Field>
          <Field label="עד תאריך">
            <input type="date" value={to} onChange={(e) => e.target.value && setTo(e.target.value)} className={inputCls} />
          </Field>
        </div>
        <ErrorBox>{error}</ErrorBox>
        {done && <div className="rounded-2xl bg-sage-soft text-sage-dark px-4 py-3 text-[15px]">{done}</div>}
        <button onClick={run} disabled={busy} className="h-[58px] rounded-full bg-rose text-white font-bold text-[17px] flex items-center justify-center gap-2 disabled:opacity-60">
          <Icon name="download" />
          {busy ? 'מכין את הקובץ…' : 'הורדת קובץ אקסל'}
        </button>
      </div>
    </Page>
  )
}
