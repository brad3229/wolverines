import { Link } from 'react-router-dom'
import { todayLocalDateString } from '../lib/dates'
import type { Attendance, DrillEvent, SutaRequest } from '../types/database'

// On a Soldier's upcoming drill: a big "Can't make it?" button that opens the SUTA form
// with this drill picked, or, once they've asked, where that request stands.
export function CantMakeIt({
  event,
  request,
  record,
  className = 'mb-6',
}: {
  event: DrillEvent
  request: SutaRequest | undefined
  record: Attendance | null | undefined
  className?: string
}) {
  if (request) {
    const status =
      request.status === 'approved'
        ? { label: 'APPROVED', className: 'bg-good-bg text-good-ink' }
        : request.status === 'denied'
          ? { label: 'DENIED', className: 'bg-bad-bg text-bad-ink' }
          : request.correction_notes
            ? { label: 'NEEDS A FIX', className: 'bg-warn-bg text-warn-ink' }
            : { label: 'WAITING', className: 'bg-warn-bg text-warn-ink' }
    return (
      <Link
        to="/soldier/suta"
        className={`${className} flex items-center justify-between gap-3 rounded-xl border border-line bg-panel px-4 py-3 text-sm`}
      >
        <span className="font-semibold text-ink">You asked off this drill</span>
        <span className={`rounded-md px-2.5 py-1 text-[11px] font-bold tracking-wide ${status.className}`}>{status.label}</span>
      </Link>
    )
  }

  // Already checked in, or marked by cadre, or the drill is over or off: nothing to ask.
  if (record || event.cancelled_at || event.end_date < todayLocalDateString()) return null

  return (
    <Link
      to={`/soldier/suta?event=${event.id}`}
      className={`${className} block rounded-xl border border-line bg-panel px-4 py-3.5 text-center text-sm font-bold tracking-wide text-ink active:bg-surface-raised`}
    >
      CAN&rsquo;T MAKE IT? TELL YOUR CHAIN OF COMMAND
    </Link>
  )
}
