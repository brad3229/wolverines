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

    const { action, email, soldierId } = await req.json()
    // Copies of ATLAS from before invite codes send no action and expect an email.
    if (action !== 'create' && action !== 'status' && action !== 'reset') {
      return new Response(JSON.stringify({ error: 'ATLAS was updated. Close it, reopen it and try again.' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }
    if (!soldierId || (action === 'create' && !email)) {
      return new Response(JSON.stringify({ error: 'email and soldierId are required' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    // Only for a Soldier on one of the caller's rosters: the service-level client below
    // can reach every unit's accounts.
    const { data: canAdmin } = await callerClient.rpc('can_admin_soldier', { p_soldier_id: soldierId })
    if (canAdmin !== true) {
      return new Response(JSON.stringify({ error: "That Soldier isn't in your unit." }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const adminClient = createClient(
      Deno.env.get('SUPABASE_URL')!,
      JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS')!).default,
    )

    // Re-inviting hits a pending auth user left over from the earlier invite. Nothing was
    // ever set up on it (no confirmed sign-in), so it's safe to drop and re-create, which
    // also kills the earlier code. An account the Soldier has actually signed into is left
    // alone and reported back as a real error.
    const { data: existingSoldier, error: soldierError } = await adminClient
      .from('soldiers')
      .select('profile_id')
      .eq('id', soldierId)
      .single()
    if (soldierError) {
      return new Response(JSON.stringify({ error: soldierError.message }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }
    const { data: existingUser, error: userError } = existingSoldier.profile_id
      ? await adminClient.auth.admin.getUserById(existingSoldier.profile_id)
      : { data: null, error: null }
    // Anything but "no such user" leaves it unknown whether the account is active, so stop
    // here rather than risk replacing it.
    if (userError && userError.status !== 404) throw userError

    if (action === 'status') {
      const lastSignInAt = existingUser?.user?.last_sign_in_at ?? null
      // `accepted` is for copies of ATLAS from before password resets.
      return new Response(JSON.stringify({ lastSignInAt, accepted: lastSignInAt !== null }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    if (action === 'reset') {
      const user = existingUser?.user
      if (!user?.email || !user.last_sign_in_at) {
        return new Response(JSON.stringify({ error: 'This Soldier has no active account to reset.' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        })
      }
      const { data: recovery, error: recoveryError } = await adminClient.auth.admin.generateLink({
        type: 'recovery',
        email: user.email,
      })
      if (recoveryError) throw recoveryError
      return new Response(
        JSON.stringify({
          token: recovery.properties.hashed_token,
          email: user.email,
          lastSignInAt: user.last_sign_in_at,
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      )
    }

    if (existingSoldier.profile_id) {
      if (existingUser?.user) {
        if (existingUser.user.last_sign_in_at) {
          return new Response(
            JSON.stringify({
              error: 'This Soldier already has an active account.',
            }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
          )
        }
        const { error: deleteError } = await adminClient.auth.admin.deleteUser(existingSoldier.profile_id)
        if (deleteError) throw deleteError
      }
    }

    const { data: invited, error: inviteError } = await adminClient.auth.admin.generateLink({
      type: 'invite',
      email,
    })
    if (inviteError) {
      return new Response(JSON.stringify({ error: inviteError.message }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const { error: linkError } = await adminClient
      .from('soldiers')
      .update({ profile_id: invited.user.id })
      .eq('id', soldierId)
    if (linkError) {
      // Left behind, it would block every later invite to this email.
      await adminClient.auth.admin.deleteUser(invited.user.id)
      return new Response(JSON.stringify({ error: linkError.message }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    return new Response(JSON.stringify({ token: invited.properties.hashed_token }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  } catch (err) {
    return new Response(JSON.stringify({ error: err instanceof Error ? err.message : 'Unknown error' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }
})
