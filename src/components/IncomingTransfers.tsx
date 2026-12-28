import { useEffect, useState } from 'react'
import { acceptTransfer, declineTransfer, listIncomingTransfers, type IncomingTransfer } from '../lib/transfers'
import { errorMessage } from '../lib/errors'
import { useAuth } from '../hooks/useAuth'

// Top of the Roster: Soldiers another unit is sending here, waiting for a yes or no.
export function IncomingTransfers({ onAccepted }: { onAccepted: () => void }) {
  const { refreshPendingCounts } = useAuth()
  const [transfers, setTransfers] = useState<IncomingTransfer[]>([])
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  function refresh() {
    listIncomingTransfers()
      .then(setTransfers)
      .catch(() => setTransfers([]))
  }

  useEffect(refresh, [])

  async function decide(transfer: IncomingTransfer, accept: boolean) {
    setBusyId(transfer.id)
    setError(null)
    try {
      if (accept) await acceptTransfer(transfer.id)
      else await declineTransfer(transfer.id)
      refresh()
      refreshPendingCounts()
      if (accept) onAccepted()
    } catch (err) {
      setError(errorMessage(err, accept ? 'Failed to accept transfer' : 'Failed to decline transfer'))
      refresh()
    } finally {
      setBusyId(null)
    }
  }

  if (transfers.length === 0) return null

  return (
    <div className="mb-6 rounded-xl border border-accent bg-panel p-4 sm:p-5">
      <h2 className="mb-3 font-display text-[15px] font-semibold tracking-wide text-ink">
        {transfers.length === 1 ? 'SOLDIER TRANSFERRING IN' : `${transfers.length} SOLDIERS TRANSFERRING IN`}
      </h2>
      <div className="flex flex-col gap-3">
        {transfers.map((t) => {
          const busy = busyId === t.id
          return (
            <div key={t.id} className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-ink">
                <span className="font-semibold">
                  {t.soldier_rank} {t.soldier_last_name}, {t.soldier_first_name}
                </span>{' '}
                <span className="text-ink-muted">from {t.from_unit_name}</span>
              </p>
              <div className="flex gap-2">
                <button
                  disabled={busy}
                  onClick={() => decide(t, true)}
                  className="rounded-md bg-accent px-4 py-2 text-xs font-bold tracking-wide text-accent-ink disabled:opacity-50"
                >
                  {busy ? 'SAVING...' : 'ACCEPT'}
                </button>
                <button
                  disabled={busy}
                  onClick={() => decide(t, false)}
                  className="rounded-md bg-neutral-bg px-4 py-2 text-xs font-bold tracking-wide text-neutral-ink disabled:opacity-50"
                >
                  DECLINE
                </button>
              </div>
            </div>
          )
        })}
      </div>
      <p className="mt-3 text-xs text-ink-muted">
        Accepting adds them to your roster with their profile, AFT scores and weapons quals.
      </p>
      {error && <p className="mt-2 text-sm text-bad-ink">{error}</p>}
    </div>
  )
}
