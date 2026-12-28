import { useAuth } from '../hooks/useAuth'
import { switchActiveUnit } from '../lib/activeUnit'

// Only for someone in more than one unit. Switching reloads ATLAS in the chosen unit.
export function UnitSwitcher() {
  const { units, unit } = useAuth()
  if (units.length < 2) return null

  return (
    <>
      <h2 className="mb-2.5 font-display text-sm font-semibold tracking-wide text-ink-dim">UNIT</h2>
      <div className="mb-6 rounded-xl border border-line bg-panel p-1.5">
        {units.map((u) => {
          const current = u.id === unit?.id
          return (
            <button
              key={u.id}
              onClick={() => !current && switchActiveUnit(u.id)}
              aria-current={current ? 'true' : undefined}
              className={`flex w-full items-center justify-between rounded-lg px-3 py-3 text-left text-sm ${
                current ? 'bg-line-soft font-semibold text-ink' : 'text-ink-dim hover:bg-line-soft'
              }`}
            >
              <span>
                {u.name}
                <span className="ml-2 text-[11px] font-normal text-ink-muted">{u.is_admin ? 'Admin' : 'Soldier'}</span>
              </span>
              {current && <span className="text-[11px] font-bold tracking-wide text-ink-muted">CURRENT</span>}
            </button>
          )
        })}
      </div>
    </>
  )
}
