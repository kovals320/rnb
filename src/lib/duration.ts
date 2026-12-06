export const minutesBetween = (from: string | null, to: string | null) => {
  if (!from || !to) return null
  const m = (new Date(to).getTime() - new Date(from).getTime()) / 60000
  return m > 0 ? m : null
}

export function fmtDuration(min: number | null | undefined) {
  if (min == null) return '—'
  const m = Math.round(min)
  if (m < 60) return `${m} דק׳`
  const h = Math.floor(m / 60)
  const r = m % 60
  return `${h}:${String(r).padStart(2, '0')} ש׳`
}

export const clock = (iso: string) => new Date(iso).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jerusalem' })
