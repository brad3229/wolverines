import { createClient } from 'jsr:@supabase/supabase-js@2'
import * as webpush from 'npm:web-push'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  // Only the scheduled job knows this secret. Deployed with JWT verification
  // off, so this check is the only thing stopping strangers from triggering
  // notifications -- a missing secret must refuse everyone, not allow everyone.
  const cronSecret = Deno.env.get('CRON_SECRET')
  if (!cronSecret || req.headers.get('x-cron-secret') !== cronSecret) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }

  webpush.setVapidDetails(
    Deno.env.get('VAPID_SUBJECT')!,
    Deno.env.get('VAPID_PUBLIC_KEY')!,
    Deno.env.get('VAPID_PRIVATE_KEY')!,
  )

  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS')!).default)

  // Two scheduled jobs call this: 13:00 UTC with {} (drills a week out) and 23:00 UTC
  // with {"days": 1} (drills tomorrow). Both run while the UTC date is still today's
  // date in Eastern time, so UTC date math gives the right day.
  let days = 7
  try {
    const body = await req.json()
    if (body?.days === 1) days = 1
  } catch {
    // No body: the weekly reminder.
  }
  const target = new Date()
  target.setUTCDate(target.getUTCDate() + days)
  const targetDate = target.toISOString().split('T')[0]

  const { data: events, error: eventsError } = await supabase
    .from('drill_events')
    .select('*')
    .eq('event_date', targetDate)
    .is('cancelled_at', null)

  if (eventsError) {
    return new Response(JSON.stringify({ error: eventsError.message }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }

  if (!events?.length) {
    return new Response(
      JSON.stringify({ sent: 0, reason: `No events on ${targetDate}` }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    )
  }

  const { data: subscriptions } = await supabase
    .from('push_subscriptions')
    .select('profile_id, endpoint, p256dh, auth')

  if (!subscriptions?.length) {
    return new Response(
      JSON.stringify({ sent: 0, reason: 'No push subscriptions' }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    )
  }

  // A drill goes only to its own unit: Soldiers on its current roster and its admins.
  const unitIds = [...new Set(events.map((event) => event.unit_id as string))]
  const [{ data: roster, error: rosterError }, { data: admins, error: adminsError }] = await Promise.all([
    supabase.from('unit_soldiers').select('unit_id, soldiers(profile_id)').in('unit_id', unitIds).is('left_at', null),
    supabase.from('unit_admins').select('unit_id, profile_id').in('unit_id', unitIds),
  ])
  if (rosterError || adminsError) {
    return new Response(JSON.stringify({ error: (rosterError ?? adminsError)!.message }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }
  const membersByUnit = new Map<string, Set<string>>()
  const addMember = (unitId: string, profileId: string | null | undefined) => {
    if (!profileId) return
    if (!membersByUnit.has(unitId)) membersByUnit.set(unitId, new Set())
    membersByUnit.get(unitId)!.add(profileId)
  }
  for (const row of roster ?? []) {
    const soldier = row.soldiers as unknown as { profile_id: string | null } | null
    addMember(row.unit_id, soldier?.profile_id)
  }
  for (const row of admins ?? []) addMember(row.unit_id, row.profile_id)

  let sent = 0
  const stale: string[] = []

  for (const event of events) {
    const members = membersByUnit.get(event.unit_id) ?? new Set<string>()
    const eventDate = new Date(event.event_date + 'T00:00:00')
    const dateStr = eventDate.toLocaleDateString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    })
    // "07:00:00" -> "0700", how the unit writes it.
    const report = event.start_time ? String(event.start_time).slice(0, 5).replace(':', '') : null
    const bodyParts =
      days === 1
        ? [
            report ? `Report ${report}` : null,
            event.location,
            event.uniform ? `Wear: ${event.uniform}` : null,
            event.bring_items ? 'Check what to bring in ATLAS' : null,
          ]
        : [dateStr, event.location, report ? `Report at ${report}` : null]
    const payload = JSON.stringify({
      title: days === 1 ? `Drill tomorrow — ${event.title}` : `Drill in 7 days — ${event.title}`,
      body: bodyParts.filter(Boolean).join(' · '),
      url: '/wolverines/',
    })

    for (const sub of subscriptions) {
      if (!members.has(sub.profile_id)) continue
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          payload,
        )
        sent++
      } catch (err: unknown) {
        const status = (err as { statusCode?: number }).statusCode
        if (status === 410 || status === 404) {
          stale.push(sub.endpoint)
        }
      }
    }
  }

  if (stale.length) {
    await supabase.from('push_subscriptions').delete().in('endpoint', stale)
  }

  return new Response(
    JSON.stringify({ sent, stale_removed: stale.length }),
    { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
  )
})
