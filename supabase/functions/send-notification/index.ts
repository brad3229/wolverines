import { createClient } from 'jsr:@supabase/supabase-js@2'
import * as webpush from 'npm:web-push'

// These show on lock screens, so Soldiers only learn that something changed, not
// what was decided or why.
const SOLDIER_TITLE: Record<string, string> = {
  '/soldier/suta': 'Update on your SUTA request',
  '/soldier/pay-issues': 'Update on your pay issue',
  '/soldier/gear-requests': 'Update on your gear request',
  '/soldier/profile': 'Update on your profile change',
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

// Called by the push_notification database trigger, never by a browser.
Deno.serve(async (req) => {
  // Deployed with JWT verification off, so this check is the only thing stopping
  // strangers -- a missing secret must refuse everyone, not allow everyone.
  const cronSecret = Deno.env.get('CRON_SECRET')
  if (!cronSecret || req.headers.get('x-cron-secret') !== cronSecret) return json({ error: 'Unauthorized' }, 401)

  const { notificationId } = await req.json()
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS')!).default)

  const { data: notification, error } = await supabase
    .from('notifications')
    .select('id, profile_id, title, body, link')
    .eq('id', notificationId)
    .single()
  if (error) return json({ error: error.message }, 500)

  const forAdmin = notification.link?.startsWith('/admin/') ?? false
  if (forAdmin) {
    const { data: settings, error: settingsError } = await supabase
      .from('notification_settings')
      .select('request_alerts')
      .eq('profile_id', notification.profile_id)
      .maybeSingle()
    if (settingsError) return json({ error: settingsError.message }, 500)
    if (settings?.request_alerts === false) return json({ sent: 0, reason: 'Request alerts are off' })
  }

  const { data: subscriptions, error: subscriptionsError } = await supabase
    .from('push_subscriptions')
    .select('endpoint, p256dh, auth')
    .eq('profile_id', notification.profile_id)
  if (subscriptionsError) return json({ error: subscriptionsError.message }, 500)

  webpush.setVapidDetails(
    Deno.env.get('VAPID_SUBJECT')!,
    Deno.env.get('VAPID_PUBLIC_KEY')!,
    Deno.env.get('VAPID_PRIVATE_KEY')!,
  )
  const payload = JSON.stringify({
    title: forAdmin ? notification.title : (SOLDIER_TITLE[notification.link] ?? 'Update in ATLAS'),
    body: forAdmin ? notification.body : 'Tap to see it.',
    url: `/wolverines${notification.link ?? '/'}`,
    tag: notification.id,
  })

  let sent = 0
  const stale: string[] = []
  const failed: number[] = []
  await Promise.all(
    subscriptions.map(async (sub) => {
      try {
        await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, payload)
        sent++
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode ?? 0
        if (status === 404 || status === 410) stale.push(sub.endpoint)
        else failed.push(status)
      }
    }),
  )
  if (stale.length) await supabase.from('push_subscriptions').delete().in('endpoint', stale)

  return json({ sent, stale_removed: stale.length, failed })
})
