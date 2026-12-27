import { createClient } from 'jsr:@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

// Removes every MFA factor from another admin's account -- the escape hatch
// for a lost authenticator now that MFA is mandatory for the admin role (see
// migration 20260808000000). A user can already unenroll their OWN factors
// straight from the client SDK (Security page's "Disable 2FA"); this exists
// specifically for the case where they can't sign in to do that themselves.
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
    if (!caller) {
      return new Response(JSON.stringify({ error: 'Not authenticated' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    // is_admin() also requires 2FA or a passkey, so a stolen password alone
    // can't reach the service-level access below.
    const { data: isAdmin } = await callerClient.rpc('is_admin')
    if (isAdmin !== true) {
      return new Response(JSON.stringify({ error: 'Admin only. Sign in with 2FA or a passkey.' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const { profileId } = await req.json()
    if (!profileId) {
      return new Response(JSON.stringify({ error: 'profileId is required' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    // Only for an admin of one of the caller's units: the service-level client below can
    // remove anyone's second factor.
    const { data: canAdmin } = await callerClient.rpc('can_admin_profile', { p_profile_id: profileId })
    if (canAdmin !== true) {
      return new Response(JSON.stringify({ error: "That account isn't in your unit." }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const adminClient = createClient(
      Deno.env.get('SUPABASE_URL')!,
      JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS')!).default,
    )

    const { data: targetProfile } = await adminClient.from('profiles').select('role').eq('id', profileId).single()
    if (targetProfile?.role !== 'admin') {
      return new Response(JSON.stringify({ error: 'That account is not an admin' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const { data: targetUser, error: getUserError } = await adminClient.auth.admin.getUserById(profileId)
    if (getUserError || !targetUser?.user) {
      return new Response(JSON.stringify({ error: getUserError?.message ?? 'User not found' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const factors = targetUser.user.factors ?? []
    for (const factor of factors) {
      const { error: deleteError } = await adminClient.auth.admin.mfa.deleteFactor({ userId: profileId, id: factor.id })
      if (deleteError) {
        return new Response(JSON.stringify({ error: `Failed to remove factor ${factor.id}: ${deleteError.message}` }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        })
      }
    }

    return new Response(JSON.stringify({ profileId, factorsRemoved: factors.length }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  } catch (err) {
    return new Response(JSON.stringify({ error: err instanceof Error ? err.message : 'Unknown error' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }
})
