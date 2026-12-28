import { useState } from 'react'
import { takeUnitChangeNotice } from '../lib/activeUnit'

// Shown once after ATLAS reloads itself because the person's unit or access changed
// while the app was open (see the recheck in useAuth).
export function UnitChangeNotice() {
  const [message, setMessage] = useState(takeUnitChangeNotice)
  if (!message) return null
  return (
    <div className="mb-4 flex items-start justify-between gap-3 rounded-xl border border-accent/40 bg-panel px-4 py-3 text-sm text-ink">
      <span>{message}</span>
      <button onClick={() => setMessage(null)} className="text-xs font-bold tracking-wide text-ink-muted">
        OK
      </button>
    </div>
  )
}
