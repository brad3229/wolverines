import { useEffect, useState } from 'react'
import {
  acceptJoinRequest,
  cancelTransferAsSuperAdmin,
  declineJoinRequest,
  listJoinRequests,
  type JoinRequest,
  completeTransferAsSuperAdmin,
  findSoldierByDodId,
  listAllPendingTransfers,
  moveSoldierAsSuperAdmin,
  type FoundSoldier,
  type PendingTransfer,
  type UnitOverview,
} from '../lib/units'
import { errorMessage } from '../lib/errors'
import { formatDate } from '../lib/dates'

const buttonClass = 'rounded-md px-3 py-1.5 text-[11px] font-bold tracking-wide disabled:opacity-50'
const inputClass =
  'w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none'

// Super-admin override for transfers a unit won't or can't finish.
export function TransferOverride({ units, onChanged }: { units: UnitOverview[]; onChanged: () => void }) {
  return (
    <>
      <JoinRequests onChanged={onChanged} />
      <StuckTransfers onChanged={onChanged} />
      <MoveSoldier units={units} onChanged={onChanged} />
    </>
  )
}

// A unit tried to add someone who already has an ATLAS record. Adding brings their
// existing record, history and sign-in; Decline if the name doesn't match (a typo'd DoD ID).
function JoinRequests({ onChanged }: { onChanged: () => void }) {
  const [requests, setRequests] = useState<JoinRequest[]>([])
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  function refresh() {
    listJoinRequests().then(setRequests).catch(() => setRequests([]))
  }

  useEffect(refresh, [])

  async function decide(id: string, accept: boolean) {
    setBusyId(id)
    setError(null)
    try {
      if (accept) await acceptJoinRequest(id)
      else await declineJoinRequest(id)
      onChanged()
    } catch (err) {
      setError(errorMessage(err, accept ? 'Failed to add Soldier' : 'Failed to decline request'))
    } finally {
      refresh()
      setBusyId(null)
    }
  }

  if (requests.length === 0) return null

  const typed = (r: JoinRequest) =>
    [r.entered_rank, [r.entered_last_name, r.entered_first_name].filter(Boolean).join(', ')].filter(Boolean).join(' ') || '(no name)'

  return (
    <div className="mb-6 rounded-xl border border-line bg-panel p-4 sm:p-5">
      <h2 className="mb-1 font-display text-[15px] font-semibold tracking-wide text-ink-dim">ALREADY IN ATLAS</h2>
      <p className="mb-3 text-xs text-ink-muted">
        A unit tried to add someone whose DoD ID is already in ATLAS. Add them to bring their existing record. Decline if the
        names don&rsquo;t match.
      </p>
      <div className="flex flex-col gap-3">
        {requests.map((r) => {
          const busy = busyId === r.id
          return (
            <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-line-soft pt-3 first:border-0 first:pt-0">
              <div className="text-sm">
                <div className="font-semibold text-ink">
                  {r.soldier_rank} {r.soldier_last_name}, {r.soldier_first_name}
                </div>
                <div className="text-xs text-ink-muted">
                  {r.current_units ? `In ${r.current_units}` : 'Not in any unit'} · {r.unit_name} wants them · sent{' '}
                  {formatDate(r.requested_at.slice(0, 10))}
                </div>
                <div className="text-xs text-ink-muted">They typed: {typed(r)}</div>
                {r.current_units && (
                  <div className="text-xs text-warn-ink">Adding them takes them off {r.current_units}.</div>
                )}
              </div>
              <div className="flex gap-2">
                <button disabled={busy} onClick={() => decide(r.id, true)} className={`${buttonClass} bg-accent text-accent-ink`}>
                  {busy ? 'SAVING...' : `ADD TO ${r.unit_name.toUpperCase()}`}
                </button>
                <button disabled={busy} onClick={() => decide(r.id, false)} className={`${buttonClass} bg-neutral-bg text-neutral-ink`}>
                  DECLINE
                </button>
              </div>
            </div>
          )
        })}
      </div>
      {error && <p className="mt-3 text-sm text-bad-ink">{error}</p>}
    </div>
  )
}

// Every waiting transfer. Normally the gaining unit accepts; this is for when it won't,
// or has no admin yet.
function StuckTransfers({ onChanged }: { onChanged: () => void }) {
  const [transfers, setTransfers] = useState<PendingTransfer[]>([])
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  function refresh() {
    listAllPendingTransfers().then(setTransfers).catch(() => setTransfers([]))
  }

  useEffect(refresh, [])

  async function decide(id: string, complete: boolean) {
    setBusyId(id)
    setError(null)
    try {
      if (complete) await completeTransferAsSuperAdmin(id)
      else await cancelTransferAsSuperAdmin(id)
      refresh()
      onChanged()
    } catch (err) {
      setError(errorMessage(err, complete ? 'Failed to complete transfer' : 'Failed to cancel transfer'))
      refresh()
    } finally {
      setBusyId(null)
    }
  }

  if (transfers.length === 0) return null

  return (
    <div className="mb-6 rounded-xl border border-line bg-panel p-4 sm:p-5">
      <h2 className="mb-1 font-display text-[15px] font-semibold tracking-wide text-ink-dim">WAITING TRANSFERS</h2>
      <p className="mb-3 text-xs text-ink-muted">
        The gaining unit normally accepts these. Step in only if they won&rsquo;t, or have no admin yet.
      </p>
      <div className="flex flex-col gap-3">
        {transfers.map((t) => {
          const busy = busyId === t.id
          return (
            <div key={t.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-line-soft pt-3 first:border-0 first:pt-0">
              <div className="text-sm">
                <div className="font-semibold text-ink">
                  {t.soldier_rank} {t.soldier_last_name}, {t.soldier_first_name}
                </div>
                <div className="text-xs text-ink-muted">
                  {t.from_unit_name} → {t.to_unit_name} · sent {formatDate(t.requested_at.slice(0, 10))}
                  {t.to_unit_admin_count === 0 && <span className="text-warn-ink"> · {t.to_unit_name} has no admin</span>}
                </div>
              </div>
              <div className="flex gap-2">
                <button disabled={busy} onClick={() => decide(t.id, true)} className={`${buttonClass} bg-accent text-accent-ink`}>
                  {busy ? 'SAVING...' : 'COMPLETE'}
                </button>
                <button disabled={busy} onClick={() => decide(t.id, false)} className={`${buttonClass} bg-neutral-bg text-neutral-ink`}>
                  CANCEL
                </button>
              </div>
            </div>
          )
        })}
      </div>
      {error && <p className="mt-3 text-sm text-bad-ink">{error}</p>}
    </div>
  )
}

// For when the losing unit won't send someone. Finds them by DoD ID and shows only
// rank, name and current unit before moving them.
function MoveSoldier({ units, onChanged }: { units: UnitOverview[]; onChanged: () => void }) {
  const [dodId, setDodId] = useState('')
  const [matches, setMatches] = useState<FoundSoldier[] | null>(null)
  const [picked, setPicked] = useState<FoundSoldier | null>(null)
  const [toUnitId, setToUnitId] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)

  function reset() {
    setMatches(null)
    setPicked(null)
    setToUnitId('')
    setError(null)
  }

  async function handleFind(e: React.FormEvent) {
    e.preventDefault()
    reset()
    setDone(null)
    setBusy(true)
    try {
      const found = await findSoldierByDodId(dodId)
      setMatches(found)
      if (found.length === 1) setPicked(found[0])
    } catch (err) {
      setError(errorMessage(err, 'Failed to look up DoD ID'))
    } finally {
      setBusy(false)
    }
  }

  async function handleMove() {
    if (!picked || !toUnitId) return
    setBusy(true)
    setError(null)
    try {
      await moveSoldierAsSuperAdmin(picked.id, toUnitId)
      const toName = units.find((u) => u.id === toUnitId)?.name
      setDone(`${picked.rank} ${picked.last_name} is now in ${toName}.`)
      setDodId('')
      reset()
      onChanged()
    } catch (err) {
      setError(errorMessage(err, 'Failed to move Soldier'))
    } finally {
      setBusy(false)
    }
  }

  const label = (s: FoundSoldier) => `${s.rank} ${s.last_name}, ${s.first_name}`

  return (
    <div className="mb-6 rounded-xl border border-line bg-panel p-4 sm:p-5">
      <h2 className="mb-1 font-display text-[15px] font-semibold tracking-wide text-ink-dim">MOVE A SOLDIER</h2>
      <p className="mb-3 text-xs text-ink-muted">
        For when their old unit won&rsquo;t send them. Both units and the Soldier are told it was you.
      </p>
      <form onSubmit={handleFind} className="mb-3 flex gap-2">
        <input
          value={dodId}
          onChange={(e) => setDodId(e.target.value)}
          placeholder="DoD ID"
          aria-label="DoD ID"
          inputMode="numeric"
          autoComplete="off"
          className={`${inputClass} max-w-[220px]`}
        />
        <button type="submit" disabled={busy || !dodId.trim()} className={`${buttonClass} bg-neutral-bg text-neutral-ink`}>
          FIND
        </button>
      </form>

      {matches?.length === 0 && <p className="text-sm text-ink-muted">No one in ATLAS has that DoD ID.</p>}

      {matches && matches.length > 1 && !picked && (
        <div className="mb-3 flex flex-col gap-2">
          <p className="text-xs text-warn-ink">More than one record has this DoD ID. Pick one.</p>
          {matches.map((m) => (
            <button key={m.id} onClick={() => setPicked(m)} className={`${buttonClass} bg-neutral-bg text-left text-neutral-ink`}>
              {label(m)} · {m.current_units ?? 'no unit'}
            </button>
          ))}
        </div>
      )}

      {picked && (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-ink">
            <span className="font-semibold">{label(picked)}</span>
            <span className="text-ink-muted"> · {picked.current_units ?? 'not in any unit'}</span>
          </p>
          <div className="flex flex-wrap gap-2">
            <select
              value={toUnitId}
              onChange={(e) => setToUnitId(e.target.value)}
              aria-label="Move to unit"
              className={`${inputClass} max-w-[260px]`}
            >
              <option value="">Move to…</option>
              {units
                .filter((u) => !(picked.current_units ?? '').split(', ').includes(u.name))
                .map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
            </select>
            <button disabled={busy || !toUnitId} onClick={handleMove} className={`${buttonClass} bg-accent text-accent-ink`}>
              {busy ? 'MOVING...' : 'MOVE SOLDIER'}
            </button>
          </div>
        </div>
      )}

      {done && <p className="mt-3 text-sm text-good-ink">{done}</p>}
      {error && <p className="mt-3 text-sm text-bad-ink">{error}</p>}
    </div>
  )
}
