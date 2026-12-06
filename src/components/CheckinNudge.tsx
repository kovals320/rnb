import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { today } from '../lib/dates'
import { Icon } from './ui'

// For a team leader who worked today: from 17:00 until midnight, a card linking to the daily check-in until it's answered.
export default function CheckinNudge({ date, workedToday }: { date: string; workedToday: boolean }) {
  const { isLeader, profile } = useAuth()
  const [answered, setAnswered] = useState<boolean | null>(null)
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jerusalem', hour: '2-digit', hourCycle: 'h23' }).format(new Date()))
  const relevant = isLeader && workedToday && date === today() && hour >= 17

  useEffect(() => {
    if (!relevant || !profile) return
    supabase.from('rnb_checkins').select('id').eq('leader_id', profile.id).eq('date', date).maybeSingle().then(({ data }) => setAnswered(!!data))
  }, [relevant, profile, date])

  if (!relevant || answered !== false) return null
  return (
    <Link to="/checkin" className="mx-[22px] mt-4 rounded-2xl bg-ink text-paper px-4 py-3.5 flex items-center gap-3 no-underline">
      <div className="flex-1">
        <div className="font-bold text-[16px]">איך היה היום?</div>
        <div className="text-[14px] opacity-75">שאלון של דקה לטל. אפשר עד חצות.</div>
      </div>
      <Icon name="prev" size={20} />
    </Link>
  )
}
