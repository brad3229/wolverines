import { createClient } from 'jsr:@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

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

    const { profileId, role } = await req.json()
    if (!profileId || (role !== 'admin' && role !== 'soldier')) {
      return new Response(JSON.stringify({ error: 'profileId and a valid role are required' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    // Don't let an admin strip their own admin role -- that could lock everyone out
    // with no one left able to promote a replacement.
    if (profileId === caller.id && role !== 'admin') {
      return new Response(JSON.stringify({ error: "You can't remove your own admin access" }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    // Only for an account in one of the caller's units: the service-level client below
    // can change anyone's role.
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

    const { error: updateError } = await adminClient.from('profiles').update({ role }).eq('id', profileId)
    if (updateError) {
      return new Response(JSON.stringify({ error: updateError.message }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    return new Response(JSON.stringify({ profileId, role }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  } catch (err) {
    return new Response(JSON.stringify({ error: err instanceof Error ? err.message : 'Unknown error' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }
})
