import { createClient } from '@supabase/supabase-js'
import { containsSsn, SSN_MESSAGE } from './ssn'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error(
    'Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY. Copy .env.local.example to .env.local and fill in your project values.',
  )
}

// Every database save goes through here, so no form can forget the check. The
// refusal looks like a database error, which the forms already know how to show.
const fetchWithoutSsns: typeof fetch = async (input, init) => {
  const url = input instanceof Request ? input.url : String(input)
  // Push sign-ups hold random codes from the browser, not anything typed.
  const typed = url.includes('/rest/v1/') && !url.includes('/rest/v1/push_subscriptions')
  if (typed && typeof init?.body === 'string' && containsSsn(JSON.parse(init.body))) {
    return new Response(JSON.stringify({ code: 'ssn_blocked', message: SSN_MESSAGE, details: null, hint: null }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    })
  }
  return fetch(input, init)
}

// Not parameterized with the generated Database type: without a live Supabase
// project to run `supabase gen types typescript` against, a hand-maintained
// generic drifts from the real schema silently. Each lib/*.ts function casts
// its response to the types in src/types/database.ts instead.
export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: { experimental: { passkey: true } },
  global: { fetch: fetchWithoutSsns },
})
