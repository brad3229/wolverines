import { useState } from 'react'
import { ConfirmDialog } from './ConfirmDialog'
import { formatEventDateRange, setDrillEventCancelled } from '../lib/drillEvents'
import { errorMessage } from '../lib/errors'
import type { DrillEvent } from '../types/database'

interface CancelEventDialogProps {
  event: DrillEvent
  onDismiss: () => void
  onCancelled: (event: DrillEvent) => void
}

export function CancelEventDialog({ event, onDismiss, onCancelled }: CancelEventDialogProps) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleConfirm() {
    setError(null)
    setBusy(true)
    try {
      onCancelled(await setDrillEventCancelled(event.id, true))
    } catch (err) {
      setError(errorMessage(err, 'Failed to cancel event'))
      setBusy(false)
    }
  }

  return (
    <ConfirmDialog
      title={`Cancel ${event.title}?`}
      subtitle={formatEventDateRange(event)}
      error={error}
      confirmLabel="Cancel event"
      busyLabel="Cancelling..."
      dismissLabel="Keep event"
      busy={busy}
      onConfirm={handleConfirm}
      onDismiss={onDismiss}
    >
      <p>
        It stays on the calendar marked as cancelled, with check-in and reminders off. Attendance and SUTA requests are
        kept, and you can restore it later.
      </p>
      <p className="mt-2 text-warn-ink">Soldiers aren&rsquo;t notified automatically, so let them know.</p>
    </ConfirmDialog>
  )
}
