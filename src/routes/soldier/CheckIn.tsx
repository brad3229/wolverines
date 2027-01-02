import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import {
  getDrillEvent,
  EVENT_TYPE_LABEL,
  formatEventDateRange,
  isEventOpenForCheckIn,
  googleMapsUrl,
  militaryTime,
} from '../../lib/drillEvents'
import { DrillDetails } from '../../components/DrillDetails'
import { getOwnSoldierRecord } from '../../lib/soldiers'
import { listAttendanceForEvent, markAttendance, deleteAttendance } from '../../lib/attendance'
import { listOwnSutaRequests } from '../../lib/sutaRequests'
import { CantMakeIt } from '../../components/CantMakeIt'
import { errorMessage } from '../../lib/errors'
import { formatDate, todayLocalDateString } from '../../lib/dates'
import { useAuth } from '../../hooks/useAuth'
import { BackButton } from '../../components/BackButton'
import { LoadingScreen } from '../../components/LoadingScreen'
import { IconMapPin } from '../../components/icons'
import type { Attendance, DrillEvent, Soldier, SutaRequest } from '../../types/database'

export function CheckIn() {
  const { eventId } = useParams<{ eventId: string }>()
  const { session } = useAuth()
  const [event, setEvent] = useState<DrillEvent | null>(null)
  const [soldier, setSoldier] = useState<Soldier | null>(null)
  const [record, setRecord] = useState<Attendance | null | undefined>(undefined)
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [sutaRequest, setSutaRequest] = useState<SutaRequest | undefined>(undefined)

  useEffect(() => {
    if (!eventId || !session) return
    setError(null)
    getDrillEvent(eventId)
      .then(setEvent)
      .catch((err) => setError(errorMessage(err, 'Failed to load event')))
    // The attendance list only needs eventId, and the soldier record is only used to filter
    // it afterward -- fetching them in parallel instead of chaining saves a round trip.
    // The soldier record is also cached in state so check-in/undo clicks don't re-fetch it.
    Promise.all([getOwnSoldierRecord(session.user.id), listAttendanceForEvent(eventId)])
      .then(([s, records]) => {
        setSoldier(s)
        setRecord(records.find((r) => r.soldier_id === s.id) ?? null)
        listOwnSutaRequests(s.id)
          .then((own) => setSutaRequest(own.find((r) => r.drill_event_id === eventId)))
          // Only the "Can't make it?" button is lost.
          .catch(() => {})
      })
      .catch((err) => setError(errorMessage(err, 'Failed to load check-in status')))
  }, [eventId, session])

  async function handleCheckIn(checkInStatus: 'present' | 'late') {
    if (!eventId || !session) return
    setSubmitting(true)
    setError(null)
    try {
      const soldierRecord = soldier ?? (await getOwnSoldierRecord(session.user.id))
      const updated = await markAttendance({
        drillEventId: eventId,
        soldierId: soldierRecord.id,
        status: checkInStatus,
        reason: checkInStatus === 'late' ? reason : null,
        markedBy: session.user.id,
      })
      setRecord(updated)
    } catch (err) {
      setError(errorMessage(err, 'Check-in failed'))
    } finally {
      setSubmitting(false)
    }
  }

  async function handleUndo() {
    if (!eventId || !session) return
    setSubmitting(true)
    setError(null)
    try {
      const soldierRecord = soldier ?? (await getOwnSoldierRecord(session.user.id))
      await deleteAttendance({ drillEventId: eventId, soldierId: soldierRecord.id })
      setRecord(null)
    } catch (err) {
      setError(errorMessage(err, 'Failed to undo check-in'))
    } finally {
      setSubmitting(false)
    }
  }

  if (!event || record === undefined) {
    return error ? <p className="text-sm text-bad-ink">{error}</p> : <LoadingScreen />
  }

  const today = todayLocalDateString()
  const isOpen = isEventOpenForCheckIn(event)
  const isFuture = event.event_date > today
  const badge =
    record?.status === 'late'
      ? { bg: 'bg-warn-bg', ink: 'text-warn-ink', label: 'RUNNING LATE' }
      : { bg: 'bg-good-bg', ink: 'text-good-ink', label: 'PRESENT' }
  // Marked by cadre (or by an approved SUTA request), not a check-in.
  const markedOff = record?.status === 'excused' || record?.status === 'absent'

  return (
    <div className="mx-auto max-w-[480px]">
      <BackButton to="/soldier/calendar" label="Back to calendar" />
      <p className="mb-4 flex flex-wrap items-center gap-2">
        <span className="font-display text-2xl font-semibold">{event.title}</span>
        <span className="rounded-md bg-neutral-bg px-2 py-0.5 text-[10px] font-bold tracking-wide text-neutral-ink">
          {EVENT_TYPE_LABEL[event.event_type]}
        </span>
        {event.cancelled_at && (
          <span className="rounded-md bg-bad-bg px-2 py-0.5 text-[10px] font-bold tracking-wide text-bad-ink">
            CANCELLED
          </span>
        )}
      </p>

      <div className="mb-5 rounded-xl border border-line bg-panel p-4 sm:p-5">
        <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <dt className="text-[13px] font-semibold tracking-wide text-ink-dim">DATE</dt>
            <dd className="text-lg font-semibold">{formatEventDateRange(event)}</dd>
          </div>
          {event.start_time && (
            <div>
              <dt className="text-[13px] font-semibold tracking-wide text-ink-dim">FIRST FORMATION</dt>
              <dd className="text-lg font-semibold">{militaryTime(event.start_time)}</dd>
            </div>
          )}
          {event.location && (
            <div>
              <dt className="text-[13px] font-semibold tracking-wide text-ink-dim">LOCATION</dt>
              <dd className="text-lg font-semibold">
                <a
                  href={googleMapsUrl(event.location)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-accent-soft-ink hover:underline"
                >
                  <IconMapPin className="h-4 w-4" />
                  {event.location}
                </a>
              </dd>
            </div>
          )}
          {event.notes && (
            <div className="sm:col-span-2">
              <dt className="text-[13px] font-semibold tracking-wide text-ink-dim">NOTES</dt>
              <dd className="whitespace-pre-wrap text-lg font-semibold">{event.notes}</dd>
            </div>
          )}
        </dl>
      </div>

      {!event.cancelled_at && <DrillDetails event={event} />}

      <CantMakeIt event={event} request={sutaRequest} record={record} className="mb-5" />

      {markedOff && record ? (
        <div className="rounded-xl border border-line bg-panel px-5 py-7 text-center">
          <div className="mb-1 font-display text-lg font-semibold">
            {record.status === 'excused' ? "YOU'RE EXCUSED" : 'MARKED ABSENT'}
          </div>
          {record.reason && <div className="text-sm text-ink-muted">{record.reason}</div>}
          <div className="mt-3 text-xs text-ink-muted">Questions? Ask your chain of command.</div>
        </div>
      ) : !record && isOpen ? (
        <>
          <p className="mb-2 text-xs text-ink-muted">
            This reports your status to cadre — it becomes official once confirmed at drill.
          </p>
          <div className="flex flex-col gap-2.5">
            <button
              disabled={submitting}
              onClick={() => handleCheckIn('present')}
              className="rounded-xl border border-good-border bg-good-bg py-4 text-center text-sm font-semibold tracking-wide text-good-ink transition-opacity disabled:opacity-50"
            >
              I'M PRESENT
            </button>
            <div className="rounded-xl border border-line bg-panel p-4">
              <label className="mb-2 block text-xs font-semibold tracking-wide text-ink-dim">RUNNING LATE?</label>
              <input
                placeholder="Reason (e.g. traffic)"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="mb-3 w-full rounded-md border border-line bg-surface px-3 py-2.5 text-sm text-ink focus:border-accent focus:outline-none"
              />
              <button
                disabled={submitting}
                onClick={() => handleCheckIn('late')}
                className="w-full rounded-md bg-warn-bg py-2.5 text-xs font-bold tracking-wide text-warn-ink disabled:opacity-50"
              >
                REPORT LATE
              </button>
            </div>
            {error && <p className="text-sm text-bad-ink">{error}</p>}
          </div>
        </>
      ) : !record ? (
        <div className="rounded-xl border border-line bg-panel p-5 text-center text-sm text-ink-muted">
          {event.cancelled_at
            ? 'This event was cancelled, so there is no check-in.'
            : isFuture
            ? `Check-in opens ${formatDate(event.event_date)}.`
            : "This drill has passed. Contact your cadre if your attendance wasn't recorded."}
        </div>
      ) : (
        <div className="rounded-xl border border-line bg-panel px-5 py-7 text-center">
          <div className={`mx-auto mb-3.5 flex h-12 w-12 items-center justify-center rounded-full ${badge.bg}`}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className={`h-6 w-6 ${badge.ink}`}>
              <path d="M5 13l4 4L19 7" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
          <div className="mb-1 font-display text-lg font-semibold">{badge.label}</div>
          <div className="mb-3 text-xs text-ink-muted">
            Checked in at {new Date(record.marked_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </div>
          {record.confirmed_by ? (
            <span className="inline-block rounded-md bg-good-bg px-2.5 py-1 text-[10px] font-bold tracking-wide text-good-ink">
              CONFIRMED BY CADRE
            </span>
          ) : (
            <>
              <span className="mb-3 inline-block rounded-md bg-warn-bg px-2.5 py-1 text-[10px] font-bold tracking-wide text-warn-ink">
                AWAITING CADRE CONFIRMATION
              </span>
              <div>
                <button
                  disabled={submitting}
                  onClick={handleUndo}
                  className="text-sm font-semibold text-ink-muted underline decoration-dotted hover:text-ink-dim disabled:opacity-50"
                >
                  Made a mistake? Undo check-in
                </button>
              </div>
              {error && <p className="mt-2 text-sm text-bad-ink">{error}</p>}
            </>
          )}
        </div>
      )}
    </div>
  )
}
