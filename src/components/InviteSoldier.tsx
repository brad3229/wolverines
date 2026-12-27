import { useEffect, useMemo, useState } from 'react'
import { encode } from 'uqr'
import { createPasswordReset, createSoldierInvite, getLastSignIn } from '../lib/adminApi'
import { buildInviteUrl } from '../lib/invite'
import { errorMessage } from '../lib/errors'
import { useAuth } from '../hooks/useAuth'
import type { Soldier } from '../types/database'

const SIGN_IN_POLL_MS = 5000

// Always dark on white with a wide border, whatever the theme: phone cameras
// struggle with anything else.
function QrCode({ value }: { value: string }) {
  const { size, path } = useMemo(() => {
    const { data, size } = encode(value, { border: 4 })
    const path = data.flatMap((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : ''))).join('')
    return { size, path }
  }, [value])
  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      shapeRendering="crispEdges"
      role="img"
      aria-label="QR code"
      className="mx-auto w-full max-w-72 rounded-lg bg-white"
    >
      <path d={path} fill="#000" />
    </svg>
  )
}

interface CodeDialogProps {
  name: string
  phone: string | null
  soldierId: string
  url: string
  message: string
  doneMessage: string
  // The Soldier used the code once their last sign-in is no longer this.
  previousSignIn: string | null
  onClose: () => void
}

function CodeDialog({
  name,
  phone,
  soldierId,
  url,
  message,
  doneMessage,
  previousSignIn,
  onClose,
}: CodeDialogProps) {
  const [used, setUsed] = useState(false)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (used) return
    let active = true
    const timer = setInterval(() => {
      getLastSignIn(soldierId)
        .then((lastSignIn) => active && lastSignIn && lastSignIn !== previousSignIn && setUsed(true))
        // A missed check is harmless; the next one tries again.
        .catch(() => {})
    }, SIGN_IN_POLL_MS)
    return () => {
      active = false
      clearInterval(timer)
    }
  }, [used, soldierId, previousSignIn])

  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
    } catch {
      window.prompt('Copy this link:', url)
    }
  }

  const smsUrl = `sms:${(phone ?? '').replace(/[^\d+]/g, '')}?&body=${encodeURIComponent(`${message} ${url}`)}`

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center overflow-y-auto bg-black/70 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="code-dialog-title"
        onKeyDown={(e) => e.key === 'Escape' && onClose()}
        className="my-auto w-full max-w-sm rounded-xl border border-line bg-panel p-5 text-center shadow-lg"
      >
        <h2 id="code-dialog-title" className="mb-4 font-display text-2xl font-semibold uppercase">
          {name}
        </h2>
        {used ? (
          <p role="status" className="rounded-lg bg-good-bg p-6 text-lg font-bold text-good-ink">
            ✓ {doneMessage}
          </p>
        ) : (
          <>
            <QrCode value={url} />
            <p className="mt-3 text-sm text-ink-dim">Have them scan this with their phone camera.</p>
            <div className="mt-4 flex gap-2">
              <a href={smsUrl} className="flex-1 rounded-md bg-accent py-3 text-xs font-bold tracking-wide text-accent-ink">
                TEXT LINK
              </a>
              <button
                type="button"
                onClick={copy}
                className="flex-1 rounded-md bg-neutral-bg py-3 text-xs font-bold tracking-wide text-neutral-ink"
              >
                {copied ? 'COPIED' : 'COPY LINK'}
              </button>
            </div>
            <p className="mt-3 text-xs text-ink-muted">Only for this Soldier. Works once, and only for a short time.</p>
          </>
        )}
        <button
          type="button"
          autoFocus
          onClick={onClose}
          className="mt-4 w-full rounded-md py-2.5 text-sm font-semibold text-ink-dim"
        >
          {used ? 'Done' : 'Close'}
        </button>
      </div>
    </div>
  )
}

const displayName = (soldier: Soldier) => `${soldier.rank} ${soldier.last_name}`

interface InviteSoldierProps {
  soldier: Soldier
  label: string
  // Called once the dialog closes, since the first invite links an account.
  onInvited: () => void
}

export function InviteSoldier({ soldier, label, onInvited }: InviteSoldierProps) {
  const { session } = useAuth()
  const [email, setEmail] = useState(soldier.personal_email ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [url, setUrl] = useState<string | null>(null)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const address = email.trim().toLowerCase()
    if (session?.user.email?.toLowerCase() === address) {
      setError("That's your own admin login email. Use the Soldier's own email instead.")
      return
    }
    setError(null)
    setBusy(true)
    try {
      const token = await createSoldierInvite({ email: address, soldierId: soldier.id })
      setUrl(buildInviteUrl({ type: 'invite', token, name: displayName(soldier), email: address }))
    } catch (err) {
      setError(errorMessage(err, 'Failed to create invite'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <form onSubmit={handleSubmit} className="flex flex-col gap-2 sm:flex-row">
        <input
          type="email"
          required
          aria-label="Soldier's email"
          placeholder="soldier@email.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="flex-1 rounded-md border border-line bg-surface px-3 py-2.5 text-sm text-ink focus:border-accent focus:outline-none"
        />
        <button
          type="submit"
          disabled={busy}
          className="rounded-md bg-accent px-6 py-2.5 text-xs font-bold tracking-wide text-accent-ink disabled:opacity-50"
        >
          {busy ? 'MAKING CODE...' : label}
        </button>
      </form>
      <p className="mt-2 text-xs text-ink-muted">Check the email. It&rsquo;s what they&rsquo;ll sign in with.</p>
      {error && <p className="mt-2 text-sm text-bad-ink">{error}</p>}
      {url && (
        <CodeDialog
          name={displayName(soldier)}
          phone={soldier.phone_number}
          soldierId={soldier.id}
          url={url}
          message="Set up your ATLAS account:"
          doneMessage="Account set up"
          previousSignIn={null}
          onClose={() => {
            setUrl(null)
            onInvited()
          }}
        />
      )}
    </>
  )
}

export function ResetPassword({ soldier }: { soldier: Soldier }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [code, setCode] = useState<{ url: string; lastSignInAt: string } | null>(null)

  async function handleReset() {
    setError(null)
    setBusy(true)
    try {
      const { token, email, lastSignInAt } = await createPasswordReset(soldier.id)
      setCode({ url: buildInviteUrl({ type: 'recovery', token, name: displayName(soldier), email }), lastSignInAt })
    } catch (err) {
      setError(errorMessage(err, 'Failed to create reset code'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <p className="mb-2 text-sm text-ink-dim">Forgot their password?</p>
      <button
        type="button"
        onClick={handleReset}
        disabled={busy}
        className="rounded-md bg-neutral-bg px-4 py-2 text-xs font-bold tracking-wide text-neutral-ink disabled:opacity-50"
      >
        {busy ? 'MAKING CODE...' : 'RESET PASSWORD'}
      </button>
      {error && <p className="mt-2 text-sm text-bad-ink">{error}</p>}
      {code && (
        <CodeDialog
          name={displayName(soldier)}
          phone={soldier.phone_number}
          soldierId={soldier.id}
          url={code.url}
          message="Make a new ATLAS password:"
          doneMessage="They're back in"
          previousSignIn={code.lastSignInAt}
          onClose={() => setCode(null)}
        />
      )}
    </>
  )
}
