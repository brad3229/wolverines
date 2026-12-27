import { useState, useSyncExternalStore } from 'react'
import type { ReactNode } from 'react'
import { supabase } from '../lib/supabaseClient'
import { errorMessage } from '../lib/errors'
import { passwordRequirements } from '../lib/password'
import type { InviteLink } from '../lib/invite'
import {
  canPromptInstall,
  isAndroid,
  isInstalled,
  isIos,
  promptInstall,
  subscribeInstallPrompt,
} from '../lib/install'

type Step = 'name' | 'password' | 'install' | 'not-me' | 'expired'

const BIG_BUTTON =
  'w-full rounded-xl bg-accent px-4 py-5 text-xl font-bold tracking-wide text-accent-ink transition-opacity disabled:opacity-40'
const SMALL_LINK = 'mt-5 w-full py-2 text-sm font-semibold text-ink-muted underline underline-offset-2'

// Remembers that this link's one-time token was already spent here, so a
// failed password save can be retried, even after a reload.
const VERIFIED_KEY = 'atlas.inviteVerified'

function readVerified(): string | null {
  try {
    return localStorage.getItem(VERIFIED_KEY)
  } catch {
    return null
  }
}

function writeVerified(token: string | null) {
  try {
    if (token) localStorage.setItem(VERIFIED_KEY, token)
    else localStorage.removeItem(VERIFIED_KEY)
  } catch {
    // Only the retry after a reload is lost.
  }
}

function Screen({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col items-center bg-surface px-6 pb-10 pt-[max(2.5rem,env(safe-area-inset-top))]">
      <img src={`${import.meta.env.BASE_URL}atlas-wordmark-dark.png`} alt="ATLAS" className="h-7 w-auto" />
      <div className="my-auto w-full max-w-sm py-8 text-center">{children}</div>
    </div>
  )
}

function PictureStep({ number, picture, children }: { number: number; picture: ReactNode; children: ReactNode }) {
  return (
    <li className="flex items-center gap-4 rounded-xl border border-line bg-panel p-4 text-left">
      <span className="font-display text-3xl font-semibold text-accent-soft-ink">{number}</span>
      <span className="flex h-14 w-14 flex-shrink-0 items-center justify-center rounded-xl bg-white text-[#0a7aff]">
        {picture}
      </span>
      <span className="text-lg font-bold leading-tight">{children}</span>
    </li>
  )
}

const pictureProps = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  className: 'h-9 w-9',
  'aria-hidden': true,
} as const

const SharePicture = (
  <svg {...pictureProps}>
    <path d="M12 14.5V3M8.5 6.2 12 3l3.5 3.2M8 9.5H5.5V21h13V9.5H16" />
  </svg>
)
const AddPicture = (
  <svg {...pictureProps}>
    <rect x="4" y="4" width="16" height="16" rx="3.5" />
    <path d="M12 8.5v7M8.5 12h7" />
  </svg>
)
const MenuPicture = (
  <svg {...pictureProps} fill="currentColor" stroke="none">
    <circle cx="12" cy="5" r="2" />
    <circle cx="12" cy="12" r="2" />
    <circle cx="12" cy="19" r="2" />
  </svg>
)
const AppPicture = <img src={`${import.meta.env.BASE_URL}icon-192.png`} alt="" className="h-14 w-14 rounded-xl" />

function InstallStep({ email, onDone }: { email: string; onDone: () => void }) {
  const canPrompt = useSyncExternalStore(subscribeInstallPrompt, canPromptInstall)
  const [installed, setInstalled] = useState(false)

  if (installed) {
    return (
      <Screen>
        <h1 className="mb-6 font-display text-4xl font-semibold">Done!</h1>
        <div className="mx-auto mb-6 w-fit">{AppPicture}</div>
        <p className="text-xl font-bold">Open ATLAS from your home screen.</p>
      </Screen>
    )
  }

  return (
    <Screen>
      <h1 className="mb-6 font-display text-3xl font-semibold">Put ATLAS on your phone</h1>
      {canPrompt ? (
        <button
          type="button"
          onClick={() => promptInstall().then(setInstalled, () => setInstalled(false))}
          className={BIG_BUTTON}
        >
          INSTALL
        </button>
      ) : (
        <ol className="flex flex-col gap-3">
          {isIos() ? (
            <>
              <PictureStep number={1} picture={SharePicture}>
                Tap Share
                <span className="mt-1 block text-sm font-normal text-ink-muted">Don&rsquo;t see it? Tap ••• first.</span>
              </PictureStep>
              <PictureStep number={2} picture={AddPicture}>
                Tap Add to Home Screen
              </PictureStep>
            </>
          ) : (
            <>
              <PictureStep number={1} picture={MenuPicture}>
                Tap the menu
              </PictureStep>
              <PictureStep number={2} picture={AddPicture}>
                Tap Add to Home screen
              </PictureStep>
            </>
          )}
          <PictureStep number={3} picture={AppPicture}>
            Open ATLAS and sign in
          </PictureStep>
        </ol>
      )}
      <p className="mt-6 text-sm text-ink-muted">
        Sign in with
        <strong className="block break-all text-base text-ink">{email}</strong>
      </p>
      <button type="button" onClick={onDone} className={SMALL_LINK}>
        Skip for now
      </button>
    </Screen>
  )
}

// What a Soldier sees after scanning an invite code. One thing per screen, one
// big button each, so tapping through without reading still ends up right.
export function AcceptInvite({ invite, onDone }: { invite: InviteLink; onDone: () => void }) {
  const [step, setStep] = useState<Step>('name')
  const [password, setPassword] = useState('')
  const [hidden, setHidden] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const requirements = passwordRequirements(password)
  const ready = requirements.every((r) => r.met)

  async function savePassword(e: React.FormEvent) {
    e.preventDefault()
    if (!ready || saving) return
    setError(null)
    setSaving(true)
    try {
      // The token is only spent here, so closing the page before this point
      // leaves the link working.
      if (readVerified() !== invite.token) {
        const { error } = await supabase.auth.verifyOtp({ token_hash: invite.token, type: 'invite' })
        if (error) {
          // Supabase answers a used, replaced or expired token with a 4xx.
          if (error.code === 'otp_expired' || error.status === 403) setStep('expired')
          else setError(error.status ? error.message : 'No signal. Try again.')
          return
        }
        writeVerified(invite.token)
      }
      const { error } = await supabase.auth.updateUser({ password })
      if (error) {
        if (error.name === 'AuthSessionMissingError') setStep('expired')
        else setError(error.status ? error.message : 'No signal. Try again.')
        return
      }
      writeVerified(null)
      window.history.replaceState(null, '', window.location.pathname)
      if (!isInstalled() && (isIos() || isAndroid())) setStep('install')
      else onDone()
    } catch (err) {
      setError(errorMessage(err, 'That didn’t work. Try again.'))
    } finally {
      setSaving(false)
    }
  }

  if (step === 'install') return <InstallStep email={invite.email} onDone={onDone} />

  if (step === 'not-me' || step === 'expired') {
    return (
      <Screen>
        <h1 className="mb-4 font-display text-4xl font-semibold">
          {step === 'expired' ? 'This code is no good' : 'Stop here'}
        </h1>
        <p className="text-xl font-bold">
          {step === 'expired' ? 'Ask your leader for a new code.' : 'Ask your leader for your own code.'}
        </p>
        {step === 'not-me' && (
          <button type="button" onClick={() => setStep('name')} className={SMALL_LINK}>
            Go back
          </button>
        )}
      </Screen>
    )
  }

  if (step === 'name') {
    return (
      <Screen>
        <h1 className="mb-10 break-words font-display text-5xl font-semibold uppercase leading-tight">
          {invite.name || 'Welcome'}
        </h1>
        <button type="button" onClick={() => setStep('password')} className={BIG_BUTTON}>
          THAT&rsquo;S ME
        </button>
        <button type="button" onClick={() => setStep('not-me')} className={SMALL_LINK}>
          Not me
        </button>
      </Screen>
    )
  }

  return (
    <Screen>
      <form onSubmit={savePassword}>
        <h1 className="mb-6 font-display text-3xl font-semibold">Make a password</h1>
        {/* Lets the phone save the password under the right login. */}
        <input type="email" autoComplete="username" value={invite.email} readOnly hidden />
        <div className="relative">
          <input
            type={hidden ? 'password' : 'text'}
            aria-label="Password"
            autoFocus
            autoComplete="new-password"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full rounded-xl border border-line bg-panel py-4 pl-4 pr-16 text-xl text-ink focus:border-accent focus:outline-none"
          />
          <button
            type="button"
            onClick={() => setHidden((h) => !h)}
            className="absolute inset-y-0 right-0 px-4 text-sm font-semibold text-ink-muted"
          >
            {hidden ? 'Show' : 'Hide'}
          </button>
        </div>
        <ul className="my-5 flex flex-wrap justify-center gap-2">
          {requirements.map((r) => (
            <li
              key={r.label}
              className={`rounded-full px-3 py-1.5 text-sm font-semibold ${
                r.met ? 'bg-good-bg text-good-ink' : 'bg-neutral-bg text-neutral-ink'
              }`}
            >
              {r.met && '✓ '}
              {r.short}
            </li>
          ))}
        </ul>
        {error && (
          <p role="alert" className="mb-4 text-base font-semibold text-bad-ink">
            {error}
          </p>
        )}
        <button type="submit" disabled={!ready || saving} className={BIG_BUTTON}>
          {saving ? 'SAVING...' : 'SAVE'}
        </button>
      </form>
    </Screen>
  )
}
