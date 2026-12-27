import { supabase } from './supabaseClient'

const VAPID_PUBLIC_KEY = import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined

// Remembers on this device whether reminders were turned on or off here, so a
// sign-up that expired can be told apart from one that was switched off.
const PREFERENCE_KEY = 'atlas.drillReminders'

export type PushStatus = 'unsupported' | 'denied' | 'subscribed' | 'unsubscribed'

function readPreference(): string | null {
  try {
    return localStorage.getItem(PREFERENCE_KEY)
  } catch {
    return null
  }
}

function writePreference(value: 'on' | 'off') {
  try {
    localStorage.setItem(PREFERENCE_KEY, value)
  } catch {
    // Storage blocked -- reminders still work, they just can't self-renew.
  }
}

function urlBase64ToUint8Array(base64: string): Uint8Array {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4)
  const b64 = (base64 + padding).replace(/-/g, '+').replace(/_/g, '/')
  const raw = window.atob(b64)
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)))
}

export function isPushSupported(): boolean {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
}

export function remindersTurnedOff(): boolean {
  return readPreference() === 'off'
}

export async function subscribeToPush(): Promise<void> {
  if (!VAPID_PUBLIC_KEY) throw new Error('Push notifications are not configured in this environment')
  const reg = await navigator.serviceWorker.ready
  const sub = await reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
  })
  const json = sub.toJSON()
  const { error } = await supabase.from('push_subscriptions').upsert({
    endpoint: json.endpoint,
    p256dh: json.keys!.p256dh,
    auth: json.keys!.auth,
  })
  if (error) {
    await sub.unsubscribe()
    throw error
  }
  writePreference('on')
}

export async function unsubscribeFromPush(): Promise<void> {
  writePreference('off')
  const reg = await navigator.serviceWorker.ready
  const sub = await reg.pushManager.getSubscription()
  if (!sub) return
  const { endpoint } = sub
  await sub.unsubscribe()
  await supabase.from('push_subscriptions').delete().eq('endpoint', endpoint)
}

async function renew(): Promise<void> {
  if (!VAPID_PUBLIC_KEY || !isPushSupported() || Notification.permission !== 'granted') return
  const reg = await navigator.serviceWorker.ready
  const sub = await reg.pushManager.getSubscription()

  if (sub) {
    const { data, error } = await supabase.from('push_subscriptions').select('endpoint').eq('endpoint', sub.endpoint)
    // Can't tell (e.g. offline) -- leave a possibly good sign-up alone.
    if (error) return
    if (data.length > 0) {
      writePreference('on')
      return
    }
    // send-drill-reminders deletes sign-ups the push service reports as dead,
    // while the browser can go on listing them. Saving the same one again
    // would just get it deleted again, so drop it and get a fresh one.
    await sub.unsubscribe()
  } else if (readPreference() !== 'on') {
    return
  }

  await subscribeToPush()
}

let renewal: Promise<void> | null = null
let renewedFor: string | null = null

// Checks this device's sign-up once per account and page load, and replaces it if
// it has expired or belongs to whoever was signed in before. Call only while signed in. Failures are swallowed: the reminder
// switch and dashboard prompt then show it as off, and the next load retries.
export function renewPushSubscription(profileId: string): Promise<void> {
  if (!renewal || renewedFor !== profileId) {
    renewedFor = profileId
    // After any earlier check, so two accounts' checks can't interleave.
    renewal = (renewal ?? Promise.resolve()).then(renew).catch(() => {})
  }
  return renewal
}

async function unlink(): Promise<void> {
  if (!isPushSupported()) return
  const reg = await navigator.serviceWorker.getRegistration()
  const sub = await reg?.pushManager.getSubscription()
  if (!sub) return
  // Removing it from the browser is enough to stop notifications by itself.
  await sub.unsubscribe()
  await supabase.from('push_subscriptions').delete().eq('endpoint', sub.endpoint)
}

const UNLINK_TIMEOUT_MS = 3000

// Stops this device getting the account's notifications, then signs out. The
// on/off preference is kept, so signing back in links the device again.
export async function signOut() {
  const timeout = new Promise((resolve) => setTimeout(resolve, UNLINK_TIMEOUT_MS))
  await Promise.race([unlink().catch(() => {}), timeout])
  renewal = null
  renewedFor = null
  return supabase.auth.signOut()
}

export async function getPushStatus(): Promise<PushStatus> {
  if (!isPushSupported()) return 'unsupported'
  if (Notification.permission === 'denied') return 'denied'
  const { data } = await supabase.auth.getSession()
  if (data.session) await renewPushSubscription(data.session.user.id)
  const reg = await navigator.serviceWorker.ready
  return (await reg.pushManager.getSubscription()) ? 'subscribed' : 'unsubscribed'
}
