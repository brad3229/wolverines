import { useEffect, useState } from 'react'
import {
  cancelTransfer,
  listOtherUnits,
  listOutgoingTransfers,
  removeFromUnit,
  requestTransfer,
  type OutgoingTransfer,
  type UnitName,
} from '../lib/transfers'
import { errorMessage } from '../lib/errors'
import { ConfirmDialog } from './ConfirmDialog'
import type { Soldier } from '../types/database'

// On a Soldier's page: send them to another unit, or take them off the roster.
export function LeavingUnit({ soldier, onRemoved }: { soldier: Soldier; onRemoved: () => void }) {
  const [pending, setPending] = useState<OutgoingTransfer | null>(null)
  const [units, setUnits] = useState<UnitName[]>([])
  const [dialog, setDialog] = useState<'transfer' | 'remove' | null>(null)
  const [toUnitId, setToUnitId] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function refresh() {
    listOutgoingTransfers()
      .then((all) => setPending(all.find((t) => t.soldier_id === soldier.id) ?? null))
      .catch(() => setPending(null))
  }

  useEffect(refresh, [soldier.id])
  useEffect(() => {
    listOtherUnits().then(setUnits).catch(() => setUnits([]))
  }, [])

  async function run(action: () => Promise<void>, fallback: string) {
    setBusy(true)
    setError(null)
    try {
      await action()
      setDialog(null)
    } catch (err) {
      setError(errorMessage(err, fallback))
    } finally {
      setBusy(false)
    }
  }

  const name = `${soldier.rank} ${soldier.last_name}`
  const toUnitName = units.find((u) => u.id === toUnitId)?.name

  return (
    <div className="mb-6 rounded-xl border border-line bg-panel p-4 sm:p-6">
      <h2 className="mb-3 font-display text-[15px] font-semibold tracking-wide text-ink-dim">LEAVING THE UNIT</h2>

      {pending ? (
        <>
          <p className="mb-3 text-sm text-ink">
            Transfer to <span className="font-semibold">{pending.to_unit_name}</span> sent. Waiting for them to accept.
          </p>
          <button
            disabled={busy}
            onClick={() => run(async () => { await cancelTransfer(pending.id); refresh() }, 'Failed to cancel transfer')}
            className="rounded-md bg-neutral-bg px-4 py-2 text-xs font-bold tracking-wide text-neutral-ink disabled:opacity-50"
          >
            {busy ? 'CANCELLING...' : 'CANCEL TRANSFER'}
          </button>
        </>
      ) : (
        <div className="flex flex-wrap gap-2">
          {units.length > 0 && (
            <button
              onClick={() => {
                setToUnitId('')
                setError(null)
                setDialog('transfer')
              }}
              className="rounded-md bg-accent px-4 py-2 text-xs font-bold tracking-wide text-accent-ink"
            >
              TRANSFER TO ANOTHER UNIT
            </button>
          )}
          <button
            onClick={() => {
              setError(null)
              setDialog('remove')
            }}
            className="rounded-md bg-bad-bg px-4 py-2 text-xs font-bold tracking-wide text-bad-ink"
          >
            REMOVE FROM UNIT
          </button>
        </div>
      )}
      {error && !dialog && <p className="mt-2 text-sm text-bad-ink">{error}</p>}

      {dialog === 'transfer' && (
        <ConfirmDialog
          title={`Transfer ${name}`}
          confirmLabel={toUnitName ? `SEND TO ${toUnitName.toUpperCase()}` : 'SEND'}
          busyLabel="SENDING..."
          busy={busy}
          disabled={!toUnitId}
          error={error}
          onConfirm={() => run(async () => { await requestTransfer(soldier.id, toUnitId); refresh() }, 'Failed to send transfer')}
          onDismiss={() => setDialog(null)}
        >
          <label className="mb-1 block text-[11px] font-semibold tracking-wide text-ink-faint" htmlFor="transfer-to">
            WHERE ARE THEY GOING?
          </label>
          <select
            id="transfer-to"
            value={toUnitId}
            onChange={(e) => setToUnitId(e.target.value)}
            className="mb-3 w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
          >
            <option value="">Pick a unit</option>
            {units.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>
          That unit&rsquo;s admins get asked to accept. Until they do, {name} stays on your roster.
        </ConfirmDialog>
      )}

      {dialog === 'remove' && (
        <ConfirmDialog
          title={`Remove ${name} from the unit?`}
          subtitle="For ETS, discharge, or a unit that doesn't use ATLAS."
          confirmLabel="REMOVE"
          busyLabel="REMOVING..."
          busy={busy}
          error={error}
          onConfirm={() => run(async () => { await removeFromUnit(soldier.id); onRemoved() }, 'Failed to remove from unit')}
          onDismiss={() => setDialog(null)}
        >
          They come off the roster, and you stop seeing their profile, AFT scores and weapons quals. Their attendance,
          counselings and requests stay with the unit under their name.
        </ConfirmDialog>
      )}
    </div>
  )
}
