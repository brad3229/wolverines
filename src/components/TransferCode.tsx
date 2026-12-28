import { useState } from 'react'
import { createTransferCode } from '../lib/transfers'
import { errorMessage } from '../lib/errors'
import { CopyButton } from './CopyButton'

// For a Soldier moving to another unit that uses ATLAS. The code lets that unit's admin
// add them, bringing their profile, AFT and weapons quals along.
export function TransferCode() {
  const [code, setCode] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleCreate() {
    setBusy(true)
    setError(null)
    try {
      setCode(await createTransferCode())
    } catch (err) {
      setError(errorMessage(err, 'Failed to make a transfer code'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <h2 className="mb-2.5 font-display text-sm font-semibold tracking-wide text-ink-dim">MOVING UNITS</h2>
      <div className="mb-6 rounded-xl border border-line bg-panel p-4 sm:p-5">
        <p className="mb-3 text-xs text-ink-muted">
          Moving to another unit that uses ATLAS? Give this code to an admin there. When they enter it, you move to their
          unit with your profile, AFT scores and weapons quals. Your old unit keeps its own records.
        </p>
        {code ? (
          <>
            <div className="mb-2 flex items-center gap-3">
              <span className="font-mono text-xl font-bold tracking-widest text-ink">{code}</span>
              <CopyButton value={code} />
            </div>
            <p className="text-xs text-ink-muted">Works once, for 7 days. Making a new code cancels this one.</p>
          </>
        ) : (
          <button
            onClick={handleCreate}
            disabled={busy}
            className="rounded-md bg-accent px-4 py-2 text-xs font-bold tracking-wide text-accent-ink disabled:opacity-50"
          >
            {busy ? 'MAKING CODE...' : 'GET A TRANSFER CODE'}
          </button>
        )}
        {error && <p className="mt-3 text-sm text-bad-ink">{error}</p>}
      </div>
    </>
  )
}
