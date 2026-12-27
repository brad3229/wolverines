export interface InviteLink {
  token: string
  name: string
  email: string
}

// Everything sits after the #, which browsers never send to a server. That
// keeps the token out of server logs and away from message-preview bots.
export function buildInviteUrl({ token, name, email }: InviteLink): string {
  const params = new URLSearchParams({ invite: token, name, email })
  return `${window.location.origin}${import.meta.env.BASE_URL}#${params}`
}

export function parseInviteHash(hash: string): InviteLink | null {
  const params = new URLSearchParams(hash.replace(/^#/, ''))
  const token = params.get('invite')
  if (!token) return null
  return { token, name: params.get('name') ?? '', email: params.get('email') ?? '' }
}
