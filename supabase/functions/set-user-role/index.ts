import { createClient } from 'jsr:@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

// Makes an account an admin of one unit, or takes that away. Being an admin of one unit
// says nothing about any other.
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const authHeader = req.headers.get('Authorization') ?? ''
    const callerClient = createClient(
      Deno.env.get('SUPABASE_URL')!,
      JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS')!).default,
      { global: { headers: { Authorization: authHeader } } },
    )

    const {
      data: { user: caller },
    } = await callerClient.auth.getUser()
    if (!caller) return json({ error: 'Not authenticated' }, 401)

    const { profileId, role, unitId } = await req.json()
    // Copies of ATLAS from before units send no unitId and meant every unit at once.
    if (!unitId) return json({ error: 'ATLAS was updated. Close it, reopen it and try again.' }, 400)
    if (!profileId || (role !== 'admin' && role !== 'soldier')) {
      return json({ error: 'profileId and a valid role are required' }, 400)
    }

    // is_unit_admin() also requires 2FA or a passkey, so a stolen password alone
    // can't reach the service-level access below.
    const { data: isUnitAdmin } = await callerClient.rpc('is_unit_admin', { p_unit_id: unitId })
    if (isUnitAdmin !== true) return json({ error: "Admin only for this unit. Sign in with 2FA or a passkey." }, 403)

    // Don't let an admin strip their own admin role -- that could leave the unit with no
    // one able to promote a replacement.
    if (profileId === caller.id && role !== 'admin') {
      return json({ error: "You can't remove your own admin access" }, 400)
    }

    const adminClient = createClient(
      Deno.env.get('SUPABASE_URL')!,
      JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS')!).default,
    )

    if (role === 'admin') {
      // Only someone on this unit's roster can be made its admin.
      const { data: onRoster, error: rosterError } = await adminClient
        .from('unit_soldiers')
        .select('id, soldiers!inner(profile_id)')
        .eq('unit_id', unitId)
        .is('left_at', null)
        .eq('soldiers.profile_id', profileId)
        .limit(1)
      if (rosterError) return json({ error: rosterError.message }, 400)
      if (!onRoster?.length) return json({ error: "That account isn't on this unit's roster." }, 400)

      const { error } = await adminClient
        .from('unit_admins')
        .upsert({ unit_id: unitId, profile_id: profileId, granted_by: caller.id }, { onConflict: 'unit_id,profile_id', ignoreDuplicates: true })
      if (error) return json({ error: error.message }, 400)
    } else {
      const { error } = await adminClient.from('unit_admins').delete().eq('unit_id', unitId).eq('profile_id', profileId)
      if (error) return json({ error: error.message }, 400)
    }

    return json({ profileId, role, unitId })
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : 'Unknown error' }, 500)
  }
})
