import { useEffect, useState } from 'react'
import { useAuth } from '../lib/auth'
import { enablePush, pushState, syncPush, type PushState } from '../lib/push'
import { errText } from '../lib/supabase'
import { Icon } from './ui'

// Shown to people who should receive notifications, until they're on for this device.
export default function PushPrompt() {
  const { profile } = useAuth()
  const [state, setState] = useState<PushState | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const wants = !!profile?.active && (profile.notify_start || profile.role === 'team_leader')

  useEffect(() => {
    if (!wants || !profile) return
    pushState().then((s) => {
      setState(s)
      if (s === 'on') syncPush(profile.id)
    })
  }, [wants, profile])

  if (!wants || !state || state === 'on' || state === 'unsupported') return null

  async function on() {
    setBusy(true)
    setErr('')
    try {
      await enablePush(profile!.id)
      setState('on')
    } catch (e) {
      setErr(errText(e))
      setState(await pushState())
    }
    setBusy(false)
  }

  return (
    <div className="mx-[22px] mt-4 rounded-2xl border border-line bg-white px-4 py-3 text-[15px] flex flex-col gap-2">
      <div className="font-semibold flex items-center gap-2">
        <Icon name="leaf" size={18} />
        התראות לטלפון
      </div>
      {state === 'ios-install' ? (
        <p className="m-0 text-muted">באייפון התראות עובדות רק מהאפליקציה המותקנת: שיתוף ← הוספה למסך הבית, ואז לפתוח משם.</p>
      ) : state === 'denied' ? (
        <p className="m-0 text-muted">ההתראות חסומות בדפדפן. צריך לאפשר אותן בהגדרות האתר ולרענן.</p>
      ) : (
        <>
          <p className="m-0 text-muted">{profile!.notify_start ? 'קבלת התראה כשצוות מתחיל עבודה.' : 'קבלת תזכורות מהאפליקציה.'}</p>
          <button onClick={on} disabled={busy} className="h-11 rounded-full bg-ink text-paper font-bold disabled:opacity-60">
            {busy ? 'מפעיל…' : 'הפעלת התראות'}
          </button>
        </>
      )}
      {err && <p className="m-0 text-rose-dark text-[14px]">{err}</p>}
    </div>
  )
}
