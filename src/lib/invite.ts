// Both kinds open the same screens: `invite` sets up a new account, `recovery`
// replaces a forgotten password.
export interface InviteLink {
  type: 'invite' | 'recovery'
  token: string
  name: string
  email: string
}

// Everything sits after the #, which browsers never send to a server. That
// keeps the token out of server logs and away from message-preview bots.
export function buildInviteUrl({ type, token, name, email }: InviteLink): string {
  const params = new URLSearchParams({ [type === 'recovery' ? 'reset' : 'invite']: token, name, email })
  return `${window.location.origin}${import.meta.env.BASE_URL}#${params}`
}

export function parseInviteHash(hash: string): InviteLink | null {
  const params = new URLSearchParams(hash.replace(/^#/, ''))
  const reset = params.get('reset')
  const token = reset ?? params.get('invite')
  if (!token) return null
  return { type: reset ? 'recovery' : 'invite', token, name: params.get('name') ?? '', email: params.get('email') ?? '' }
}
