import { useState } from 'react'
import { redeemTransferCode } from '../lib/transfers'
import { errorMessage } from '../lib/errors'

// For a Soldier moving in from another unit that uses ATLAS: they make the code under
// Settings and read it out. Adding them takes them off their old unit's roster.
export function RedeemTransferCode({ onAdded, onCancel }: { onAdded: () => void; onCancel: () => void }) {
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await redeemTransferCode(code)
      onAdded()
    } catch (err) {
      setError(errorMessage(err, 'Failed to add Soldier'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="mb-6 rounded-xl border border-line bg-panel p-4 sm:p-6">
      <h2 className="mb-1 font-display text-[15px] font-semibold tracking-wide text-ink-dim">ADD BY TRANSFER CODE</h2>
      <p className="mb-3 text-sm text-ink-muted">
        For a Soldier moving here from another unit that uses ATLAS. They get the code under Settings. Their profile, AFT
        scores and weapons quals come with them, and they leave their old unit&rsquo;s roster.
      </p>
      <div className="flex gap-2">
        <input
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="XXXX-XXXX-XXXX"
          aria-label="Transfer code"
          autoComplete="off"
          spellCheck={false}
          className="w-full max-w-[220px] rounded-md border border-line bg-surface px-3 py-2 font-mono text-sm uppercase tracking-widest text-ink focus:border-accent focus:outline-none"
        />
        <button
          type="submit"
          disabled={busy || code.replace(/[^0-9a-f]/gi, '').length !== 12}
          className="rounded-md bg-accent px-4 py-2 text-xs font-bold tracking-wide text-accent-ink disabled:opacity-50"
        >
          {busy ? 'ADDING...' : 'ADD SOLDIER'}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-md bg-neutral-bg px-4 py-2 text-xs font-bold tracking-wide text-neutral-ink"
        >
          CANCEL
        </button>
      </div>
      {error && <p className="mt-3 text-sm text-bad-ink">{error}</p>}
    </form>
  )
}
