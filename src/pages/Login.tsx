import { useState, type FormEvent } from 'react'
import { Navigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { Brand, ErrorBox, Field, Icon, inputCls } from '../components/ui'

export default function Login() {
  const { session, loading } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [forgot, setForgot] = useState(false)

  if (!loading && session) return <Navigate to="/" replace />

  async function google() {
    setError('')
    setBusy(true)
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin + '/', queryParams: { prompt: 'select_account' } },
    })
    if (error) {
      setBusy(false)
      setError('הכניסה עם Google נכשלה: ' + error.message)
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    setBusy(false)
    if (error) setError(error.message.includes('Invalid') ? 'אימייל או סיסמה שגויים' : error.message)
  }

  return (
    <div className="max-w-[420px] mx-auto min-h-dvh flex flex-col px-7">
      <div className="flex-1 flex flex-col justify-center items-center text-center gap-2.5 pt-16 pb-10">
        <Icon name="leaf" size={56} stroke={1.4} className="text-rose" />
        <Brand big />
        <div className="text-[15px] text-muted">ניהול צוות הגינון</div>
      </div>
      <div className="flex flex-col gap-3.5 pb-10">
        <button type="button" onClick={google} disabled={busy} className="h-[58px] rounded-full border border-line bg-white text-ink font-bold text-[16px] flex items-center justify-center gap-3 disabled:opacity-60">
          <svg width="22" height="22" viewBox="0 0 48 48" aria-hidden="true">
            <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.6 13.3l7.9 6.1C12.4 13.7 17.7 9.5 24 9.5z" />
            <path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.7c4.3-4 6.9-9.9 6.9-17.1z" />
            <path fill="#FBBC05" d="M10.5 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C.9 16.6 0 20.2 0 24s.9 7.4 2.6 10.7l7.9-6.1z" />
            <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.8-5.8l-7.4-5.7c-2.1 1.4-4.8 2.3-8.4 2.3-6.3 0-11.6-4.2-13.5-9.9l-7.9 6.1C6.6 42.6 14.6 48 24 48z" />
          </svg>
          כניסה עם Google
        </button>
        <div className="flex items-center gap-3 text-[13px] text-muted my-1" aria-hidden="true">
          <span className="flex-1 h-px bg-line" />
          או עם אימייל וסיסמה
          <span className="flex-1 h-px bg-line" />
        </div>
      <form onSubmit={submit} className="flex flex-col gap-3.5">
        <Field label="אימייל">
          <input type="email" required autoComplete="email" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" className={inputCls + ' text-right'} />
        </Field>
        <Field label="סיסמה">
          <input type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className={inputCls} />
        </Field>
        <ErrorBox>{error}</ErrorBox>
        <button type="button" onClick={() => setForgot(!forgot)} className="self-start text-rose font-semibold text-[14px] min-h-8">
          שכחתי סיסמה
        </button>
        {forgot && <div className="text-[14px] text-muted -mt-2">פנו למנהל והוא יגדיר לכם סיסמה חדשה מתוך מסך העובדים.</div>}
        <button type="submit" disabled={busy} className="h-[58px] rounded-full bg-rose text-white font-bold text-[17px] mt-1.5 disabled:opacity-60">
          {busy ? 'נכנס…' : 'כניסה'}
        </button>
      </form>
        <div className="text-center text-[13px] text-muted mt-2">אין לך חשבון? המנהל מוסיף אותך מתוך מסך העובדים</div>
      </div>
    </div>
  )
}
