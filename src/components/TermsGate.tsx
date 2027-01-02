import { useState } from 'react'
import { AgreeCheckbox } from './AgreeCheckbox'
import { acceptTerms } from '../lib/legal'
import { signOut } from '../lib/pushNotifications'
import { errorMessage } from '../lib/errors'

// Shown once to anyone who hasn't agreed to the current Privacy Policy and Terms:
// everyone who signed up before they existed, and everyone after a new version.
export function TermsGate({ firstTime, onAccepted }: { firstTime: boolean; onAccepted: () => void }) {
  const [checked, setChecked] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function agree() {
    setSaving(true)
    setError(null)
    try {
      await acceptTerms()
      onAccepted()
    } catch (err) {
      setError(errorMessage(err, 'No signal. Try again.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="flex min-h-dvh flex-col items-center bg-surface px-6 pb-10 pt-[max(2.5rem,env(safe-area-inset-top))]">
      <img src={`${import.meta.env.BASE_URL}atlas-wordmark-dark.png`} alt="ATLAS" className="h-7 w-auto" />
      <div className="my-auto w-full max-w-sm py-8 text-center">
        <h1 className="mb-3 font-display text-3xl font-semibold">{firstTime ? 'One quick thing' : 'We updated our terms'}</h1>
        <p className="mb-6 text-base text-ink-dim">
          {firstTime
            ? 'ATLAS now has a Privacy Policy and Terms of Use. They explain what ATLAS stores about you and who can see it.'
            : 'The Privacy Policy or Terms of Use changed. Take a look, then agree to keep using ATLAS.'}
        </p>
        <AgreeCheckbox checked={checked} onChange={setChecked} />
        {error && <p className="mt-4 text-base font-semibold text-bad-ink">{error}</p>}
        <button
          type="button"
          onClick={agree}
          disabled={!checked || saving}
          className="mt-5 w-full rounded-xl bg-accent px-4 py-5 text-xl font-bold tracking-wide text-accent-ink transition-opacity disabled:opacity-40"
        >
          {saving ? 'SAVING...' : 'CONTINUE'}
        </button>
        <button type="button" onClick={() => signOut()} className="mt-5 w-full py-2 text-sm font-semibold text-ink-muted underline underline-offset-2">
          Sign out
        </button>
      </div>
    </div>
  )
}
