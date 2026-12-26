import { useEffect, useState } from 'react'
import { ConfirmDialog } from './ConfirmDialog'
import { deleteDrillEvent, formatEventDateRange } from '../lib/drillEvents'
import { listAttendanceForEvent } from '../lib/attendance'
import { listSutaRequests } from '../lib/sutaRequests'
import { errorMessage } from '../lib/errors'
import type { DrillEvent } from '../types/database'

function countLabel(count: number, noun: string) {
  return `${count} ${noun}${count === 1 ? '' : 's'}`
}

interface DeleteEventDialogProps {
  event: DrillEvent
  onCancel: () => void
  onDeleted: () => void
}

// The database cascades an event's deletion to its attendance and SUTA
// requests, so this spells out what goes with it before allowing the delete.
export function DeleteEventDialog({ event, onCancel, onDeleted }: DeleteEventDialogProps) {
  const [linked, setLinked] = useState<{ attendance: number; suta: number } | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    Promise.all([listAttendanceForEvent(event.id), listSutaRequests()])
      .then(([attendance, suta]) => {
        if (!active) return
        setLinked({
          attendance: attendance.length,
          suta: suta.filter((r) => r.drill_event_id === event.id).length,
        })
      })
      .catch((err) => active && setError(errorMessage(err, "Couldn't check what's linked to this event")))
    return () => {
      active = false
    }
  }, [event.id])

  async function handleDelete() {
    setError(null)
    setDeleting(true)
    try {
      await deleteDrillEvent(event.id)
      onDeleted()
    } catch (err) {
      setError(errorMessage(err, 'Failed to delete event'))
      setDeleting(false)
    }
  }

  const losses = linked
    ? [
        linked.attendance > 0 && countLabel(linked.attendance, 'attendance record'),
        linked.suta > 0 && countLabel(linked.suta, 'SUTA request'),
      ].filter(Boolean)
    : []

  return (
    <ConfirmDialog
      title={`Delete ${event.title}?`}
      subtitle={formatEventDateRange(event)}
      error={error}
      confirmLabel="Delete event"
      busyLabel="Deleting..."
      busy={deleting}
      disabled={!linked}
      onConfirm={handleDelete}
      onDismiss={onCancel}
    >
      {!linked && !error && <p>Checking for attendance and SUTA requests...</p>}
      {linked && losses.length > 0 && (
        <p className="rounded-lg border border-bad-border bg-bad-bg/40 p-3 text-bad-ink">
          This also permanently deletes {losses.join(' and ')}.
          {!event.cancelled_at && ' To keep them, cancel the event instead.'}
        </p>
      )}
      {linked && losses.length === 0 && <p>It has no attendance or SUTA requests.</p>}
      {linked && <p className="mt-2">This can&rsquo;t be undone.</p>}
    </ConfirmDialog>
  )
}
