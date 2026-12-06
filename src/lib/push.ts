// Web Push opt-in for this device. Subscriptions are stored per user in rnb_push_subs.
import { supabase } from './supabase'

export const VAPID_PUBLIC = 'BBcmqFIE6zCy55FR9W-fCwoa02JZ1CLpKxBCN8rw2-3seQIRZdlWMxub9W02-_Eys6nkGzwjCoYDdyCKL9urF5s'

export type PushState = 'unsupported' | 'ios-install' | 'denied' | 'off' | 'on'

const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent)
const standalone = () => window.matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true

function b64(key: string) {
  const pad = '='.repeat((4 - (key.length % 4)) % 4)
  const raw = atob((key + pad).replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(raw, (c) => c.charCodeAt(0))
}

export async function pushState(): Promise<PushState> {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return isIos() && !standalone() ? 'ios-install' : 'unsupported'
  if (Notification.permission === 'denied') return 'denied'
  const reg = await navigator.serviceWorker.getRegistration()
  const sub = await reg?.pushManager.getSubscription()
  return sub && Notification.permission === 'granted' ? 'on' : 'off'
}

async function save(sub: PushSubscription, userId: string) {
  const j = sub.toJSON()
  const { error } = await supabase.from('rnb_push_subs').upsert(
    { user_id: userId, endpoint: sub.endpoint, p256dh: j.keys!.p256dh, auth: j.keys!.auth, ua: navigator.userAgent.slice(0, 200) },
    { onConflict: 'endpoint' },
  )
  if (error) throw error
}

export async function enablePush(userId: string) {
  const perm = await Notification.requestPermission()
  if (perm !== 'granted') throw new Error(perm === 'denied' ? 'ההתראות נחסמו בדפדפן' : 'לא אושרו התראות')
  const reg = (await navigator.serviceWorker.getRegistration()) ?? (await navigator.serviceWorker.register('/sw.js'))
  await navigator.serviceWorker.ready
  const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(VAPID_PUBLIC) }))
  await save(sub, userId)
}

// Re-save the existing subscription (it can rotate, or belong to a previous login on this device).
export async function syncPush(userId: string) {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || Notification.permission !== 'granted') return
  const reg = await navigator.serviceWorker.getRegistration()
  const sub = await reg?.pushManager.getSubscription()
  if (sub) await save(sub, userId).catch(() => {})
}
