import { useEffect, useState } from 'react'
import { useAuth } from '../../hooks/useAuth'
import { switchActiveUnit } from '../../lib/activeUnit'
import { errorMessage } from '../../lib/errors'
import {
  createUnit,
  joinUnitAsAdmin,
  leaveUnitAsAdmin,
  listUnitsOverview,
  renameUnit,
  type UnitOverview,
} from '../../lib/units'
import { LoadingScreen } from '../../components/LoadingScreen'
import { TransferOverride } from '../../components/TransferOverride'

const inputClass =
  'w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none'
const buttonClass = 'rounded-md px-3 py-1.5 text-[11px] font-bold tracking-wide disabled:opacity-50'

// Super-admin only. Starting a unit: create it, join as its admin, switch to it, add
// and invite its first person, make them admin, then step back.
export function Units() {
  const { session, unit: activeUnit } = useAuth()
  const [units, setUnits] = useState<UnitOverview[] | null>(null)
  const [newName, setNewName] = useState('')
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  function refresh() {
    listUnitsOverview()
      .then(setUnits)
      .catch((err) => setError(errorMessage(err, 'Failed to load units')))
  }

  useEffect(refresh, [])

  async function run(id: string, action: () => Promise<void>, fallback: string) {
    setBusyId(id)
    setError(null)
    try {
      await action()
      refresh()
    } catch (err) {
      setError(errorMessage(err, fallback))
    } finally {
      setBusyId(null)
    }
  }

  if (!session) return null
  if (!units && !error) return <LoadingScreen />

  return (
    <div className="mx-auto max-w-[760px]">
      <p className="mb-5 text-sm text-ink-muted">
        You manage units here, but see inside one only as its admin. To start a unit, create it, join it as admin,
        switch to it, then add and invite its first person and make them admin. Step back once they&rsquo;re set up.
      </p>

      {error && <p className="mb-4 text-sm text-bad-ink">{error}</p>}

      {units && <TransferOverride units={units} onChanged={refresh} />}

      <form
        className="mb-6 flex gap-2 rounded-xl border border-line bg-panel p-4"
        onSubmit={(e) => {
          e.preventDefault()
          if (!newName.trim()) return
          run('new', async () => {
            await createUnit(newName, session.user.id)
            setNewName('')
          }, 'Failed to create unit')
        }}
      >
        <input
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder="New unit name, e.g. B Co 1-120 IN"
          aria-label="New unit name"
          className={inputClass}
        />
        <button
          type="submit"
          disabled={!newName.trim() || busyId === 'new'}
          className={`${buttonClass} flex-shrink-0 bg-accent text-accent-ink`}
        >
          {busyId === 'new' ? 'CREATING...' : 'CREATE UNIT'}
        </button>
      </form>

      <div className="flex flex-col gap-3">
        {units?.map((u) => {
          const busy = busyId === u.id
          const isActive = activeUnit?.id === u.id
          // Stepping back as the only admin would leave no one able to run the unit, and
          // from their last unit would leave the super-admin unable to reach this page.
          const lastAdmin = u.i_am_admin && u.admin_count <= 1
          const lastOwnUnit = u.i_am_admin && (units?.filter((x) => x.i_am_admin).length ?? 0) <= 1
          return (
            <div key={u.id} className="rounded-xl border border-line bg-panel p-4">
              {renaming?.id === u.id ? (
                <form
                  className="mb-3 flex gap-2"
                  onSubmit={(e) => {
                    e.preventDefault()
                    if (!renaming.name.trim()) return
                    run(u.id, async () => {
                      await renameUnit(u.id, renaming.name)
                      setRenaming(null)
                    }, 'Failed to rename unit')
                  }}
                >
                  <input
                    value={renaming.name}
                    onChange={(e) => setRenaming({ id: u.id, name: e.target.value })}
                    aria-label="Unit name"
                    className={inputClass}
                    autoFocus
                  />
                  <button type="submit" disabled={busy} className={`${buttonClass} bg-accent text-accent-ink`}>
                    SAVE
                  </button>
                  <button type="button" onClick={() => setRenaming(null)} className={`${buttonClass} bg-neutral-bg text-neutral-ink`}>
                    CANCEL
                  </button>
                </form>
              ) : (
                <div className="mb-1 flex items-baseline justify-between gap-3">
                  <h2 className="font-display text-[15px] font-semibold text-ink">{u.name}</h2>
                  {isActive && <span className="text-[11px] font-bold tracking-wide text-ink-muted">CURRENT</span>}
                </div>
              )}
              <p className="mb-3 text-xs text-ink-muted">
                {u.roster_count} on roster · {u.admin_count} {u.admin_count === 1 ? 'admin' : 'admins'}
                {u.i_am_admin && ' · you are an admin'}
              </p>
              <div className="flex flex-wrap gap-2">
                {u.i_am_admin && !isActive && (
                  <button onClick={() => switchActiveUnit(u.id)} className={`${buttonClass} bg-accent text-accent-ink`}>
                    SWITCH TO UNIT
                  </button>
                )}
                {!u.i_am_admin && (
                  <button
                    disabled={busy}
                    onClick={() => run(u.id, () => joinUnitAsAdmin(u.id, session.user.id), 'Failed to join unit')}
                    className={`${buttonClass} bg-accent text-accent-ink`}
                  >
                    {busy ? 'JOINING...' : 'JOIN AS ADMIN'}
                  </button>
                )}
                {u.i_am_admin && (
                  <button
                    disabled={busy || lastAdmin || lastOwnUnit}
                    title={
                      lastAdmin ? 'Make someone else its admin first' : lastOwnUnit ? 'Join another unit as admin first' : undefined
                    }
                    onClick={() =>
                      run(u.id, async () => {
                        await leaveUnitAsAdmin(u.id, session.user.id)
                        // No longer an admin of the unit on screen: reload into one they still work in.
                        if (isActive) window.location.assign(import.meta.env.BASE_URL)
                      }, 'Failed to step back')
                    }
                    className={`${buttonClass} bg-neutral-bg text-neutral-ink`}
                  >
                    {lastAdmin ? 'ONLY ADMIN' : lastOwnUnit ? 'YOUR ONLY UNIT' : busy ? 'STEPPING BACK...' : 'STEP BACK AS ADMIN'}
                  </button>
                )}
                {renaming?.id !== u.id && (
                  <button onClick={() => setRenaming({ id: u.id, name: u.name })} className={`${buttonClass} bg-neutral-bg text-neutral-ink`}>
                    RENAME
                  </button>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
