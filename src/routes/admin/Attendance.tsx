import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { listSoldiers } from '../../lib/soldiers'
import {
  getDrillEvent,
  updateDrillEvent,
  setDrillEventCancelled,
  EVENT_TYPE_LABEL,
  formatEventDateRange,
  googleMapsUrl,
  lastDrillWithDetails,
  listDrillEvents,
  militaryTime,
} from '../../lib/drillEvents'
import { DrillDetails } from '../../components/DrillDetails'
import { listAttendanceForEvent, markAttendance, deleteAttendance, attendanceRowClass } from '../../lib/attendance'
import { AskedOffTag } from '../../components/AskedOffTag'
import { useAskedOff } from '../../hooks/useAskedOff'
import { EventForm, eventFormValuesToPayload } from '../../components/EventForm'
import { CancelEventDialog } from '../../components/CancelEventDialog'
import { DeleteEventDialog } from '../../components/DeleteEventDialog'
import { AttendanceSummary } from '../../components/AttendanceSummary'
import { BackButton } from '../../components/BackButton'
import { LoadingScreen } from '../../components/LoadingScreen'
import { SoldierAvatar } from '../../components/SoldierAvatar'
import { PLATOONS, SQUADS } from '../../components/SoldierForm'
import { IconNote, IconMapPin } from '../../components/icons'
import { useAuth } from '../../hooks/useAuth'
import { errorMessage } from '../../lib/errors'
import { notify } from '../../lib/notifications'
import type { Attendance, AttendanceStatus, DrillEvent, Soldier } from '../../types/database'

const STATUS_OPTIONS: { value: AttendanceStatus; label: string; activeClass: string }[] = [
  { value: 'present', label: 'Present', activeClass: 'bg-good-bg text-good-ink border-good-border' },
  { value: 'late', label: 'Late', activeClass: 'bg-warn-bg text-warn-ink border-warn-border' },
  { value: 'excused', label: 'Excused', activeClass: 'bg-info-bg text-info-ink border-transparent' },
  { value: 'absent', label: 'Absent', activeClass: 'bg-bad-bg text-bad-ink border-transparent' },
]

export function AttendancePage() {
  const { eventId } = useParams<{ eventId: string }>()
  const { session, refreshPendingCounts } = useAuth()
  const navigate = useNavigate()
  const [event, setEvent] = useState<DrillEvent | null>(null)
  const [editing, setEditing] = useState(false)
  // For "Copy from last drill" while editing. Loaded only when editing starts.
  const [copySource, setCopySource] = useState<DrillEvent | null>(null)
  useEffect(() => {
    if (!editing) return
    listDrillEvents()
      .then((all) => setCopySource(lastDrillWithDetails(all, eventId)))
      .catch(() => setCopySource(null))
  }, [editing, eventId])
  const [confirmingCancel, setConfirmingCancel] = useState(false)
  const [restoring, setRestoring] = useState(false)
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const [soldiers, setSoldiers] = useState<Soldier[]>([])
  const [records, setRecords] = useState<Record<string, Attendance>>({})
  const [reasonDrafts, setReasonDrafts] = useState<Record<string, string>>({})
  const [pending, setPending] = useState<Set<string>>(new Set())
  const [error, setError] = useState<string | null>(null)
  const [noteModal, setNoteModal] = useState<{ name: string; reason: string } | null>(null)
  const askedOff = useAskedOff(eventId)

  useEffect(() => {
    if (!eventId) return
    setError(null)
    getDrillEvent(eventId)
      .then(setEvent)
      .catch((err) => setError(errorMessage(err, 'Failed to load event')))
    listSoldiers()
      .then((all) => setSoldiers(all.filter((s) => s.status === 'active')))
      .catch((err) => setError(errorMessage(err, 'Failed to load roster')))
    listAttendanceForEvent(eventId)
      .then((list) => {
        const map: Record<string, Attendance> = {}
        for (const r of list) map[r.soldier_id] = r
        setRecords(map)
      })
      .catch((err) => setError(errorMessage(err, 'Failed to load attendance')))
  }, [eventId])

  async function writeStatus(soldierId: string, status: AttendanceStatus) {
    if (!eventId || !session) throw new Error('Missing event or session')
    const reason = status === 'late' || status === 'excused' ? reasonDrafts[soldierId] ?? '' : null
    return markAttendance({
      drillEventId: eventId,
      soldierId,
      status,
      reason,
      markedBy: session.user.id,
      confirmed: true,
    })
  }

  async function setStatus(soldierId: string, status: AttendanceStatus) {
    if (pending.has(soldierId)) return
    setPending((prev) => new Set(prev).add(soldierId))
    setError(null)
    try {
      const updated = await writeStatus(soldierId, status)
      setRecords((prev) => ({ ...prev, [soldierId]: updated }))
      setReasonDrafts((prev) => {
        const next = { ...prev }
        delete next[soldierId]
        return next
      })
    } catch (err) {
      setError(errorMessage(err, 'Failed to save reason'))
    } finally {
      setPending((prev) => {
        const next = new Set(prev)
        next.delete(soldierId)
        return next
      })
    }
  }

  // Clicking the already-active status again clears it, in case it was a mis-click.
  // Updates `records` immediately (optimistic) so the button reflects the change before
  // the round trip finishes, then reconciles with the real row or rolls back on failure.
  // Guarded by `pending` so a second click can't race the first one's in-flight request.
  async function toggleStatus(soldierId: string, status: AttendanceStatus) {
    if (!eventId || pending.has(soldierId)) return
    const previous = records[soldierId]
    const isActive = previous?.status === status
    setPending((prev) => new Set(prev).add(soldierId))
    setError(null)

    if (isActive) {
      setRecords((prev) => {
        const next = { ...prev }
        delete next[soldierId]
        return next
      })
    } else {
      setRecords((prev) => ({
        ...prev,
        [soldierId]: {
          id: previous?.id ?? `optimistic-${soldierId}`,
          drill_event_id: eventId,
          soldier_id: soldierId,
          status,
          reason: previous?.reason ?? null,
          marked_by: session?.user.id ?? '',
          marked_at: new Date().toISOString(),
          confirmed_by: session?.user.id ?? null,
          confirmed_at: new Date().toISOString(),
        },
      }))
    }

    try {
      if (isActive) {
        await deleteAttendance({ drillEventId: eventId, soldierId })
      } else {
        const updated = await writeStatus(soldierId, status)
        setRecords((prev) => ({ ...prev, [soldierId]: updated }))
        // Only notify when cadre is confirming a Soldier's own unconfirmed self-report --
        // not for every routine roll-call mark, which would be noisy.
        const wasUnconfirmedSelfReport = !!previous && !previous.confirmed_by
        if (wasUnconfirmedSelfReport) {
          const targetSoldier = soldiers.find((s) => s.id === soldierId)
          notify({
            profileId: targetSoldier?.profile_id,
            title: 'Check-in confirmed',
            body: `${event?.title ?? 'Drill'} — marked ${status}`,
            link: '/soldier/calendar',
          })
        }
      }
    } catch (err) {
      setRecords((prev) => {
        const next = { ...prev }
        if (previous) next[soldierId] = previous
        else delete next[soldierId]
        return next
      })
      setError(errorMessage(err, 'Failed to update attendance'))
    } finally {
      setPending((prev) => {
        const next = new Set(prev)
        next.delete(soldierId)
        return next
      })
    }
  }

  async function handleRestore() {
    if (!eventId) return
    setError(null)
    setRestoring(true)
    try {
      setEvent(await setDrillEventCancelled(eventId, false))
    } catch (err) {
      setError(errorMessage(err, 'Failed to restore event'))
    } finally {
      setRestoring(false)
    }
  }

  if (!event) return error ? <p className="text-sm text-bad-ink">{error}</p> : <LoadingScreen />

  // Grouped platoon -> squad, each platoon its own section. Unassigned
  // platoons/squads get their own trailing group instead of being hidden.
  const platoonGroups = [...PLATOONS, null]
    .map((platoon) => ({
      platoon,
      squadGroups: [...SQUADS, null]
        .map((squad) => ({ squad, soldiers: soldiers.filter((s) => s.platoon === platoon && s.squad === squad) }))
        .filter((g) => g.soldiers.length > 0),
    }))
    .filter((g) => g.squadGroups.length > 0)

  return (
    <div className="mx-auto max-w-[760px]">
      <BackButton to="/admin/calendar" label="Back to calendar" />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <p className="flex flex-wrap items-center gap-2">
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
        <div className="flex items-center gap-5">
          <button onClick={() => setEditing((v) => !v)} className="py-1 text-sm font-semibold text-accent-soft-ink">
            {editing ? 'Close' : 'Edit event'}
          </button>
          {event.cancelled_at ? (
            <button
              onClick={handleRestore}
              disabled={restoring}
              className="py-1 text-sm font-semibold text-accent-soft-ink disabled:opacity-50"
            >
              {restoring ? 'Restoring...' : 'Restore event'}
            </button>
          ) : (
            <button onClick={() => setConfirmingCancel(true)} className="py-1 text-sm font-semibold text-warn-ink">
              Cancel event
            </button>
          )}
          <button onClick={() => setConfirmingDelete(true)} className="py-1 text-sm font-semibold text-bad-ink">
            Delete event
          </button>
        </div>
      </div>

      <div className="mb-6 rounded-xl border border-line bg-panel p-4 sm:p-6">
        {editing ? (
          <EventForm
            initial={event}
            copySource={copySource}
            submitLabel="Save Changes"
            onSubmit={async (values) => {
              if (!eventId) return
              const updated = await updateDrillEvent(eventId, eventFormValuesToPayload(values))
              setEvent(updated)
              setEditing(false)
            }}
          />
        ) : (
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
        )}
      </div>

      {!editing && <DrillDetails event={event} />}

      <h2 className="mb-2.5 font-display text-[15px] font-semibold tracking-wide text-ink-dim">ATTENDANCE</h2>
      {error && <p className="mb-2 text-sm text-bad-ink">{error}</p>}
      <AttendanceSummary soldiers={soldiers} records={records} />
      <div className="flex flex-col gap-8">
        {platoonGroups.map((pGroup) => (
          <div key={pGroup.platoon ?? 'unassigned'}>
            <h2 className="mb-3 font-display text-2xl font-bold tracking-wide text-ink">
              {pGroup.platoon ?? 'UNASSIGNED'}
            </h2>
            <div className="flex flex-col gap-4">
              {pGroup.squadGroups.map((group) => (
                <div key={group.squad ?? 'unassigned'}>
                  <h3 className="mb-2 font-display text-[15px] font-semibold tracking-wide text-ink-muted">
                    {group.squad ?? 'UNASSIGNED'} ({group.soldiers.length})
                  </h3>
                  <div className="flex flex-col gap-2">
                    {group.soldiers.map((soldier) => {
                const record = records[soldier.id]
                const needsReason = record?.status === 'late' || record?.status === 'excused'
                const isSelfReported =
                  !!record && !record.confirmed_by && (record.status === 'present' || record.status === 'late')
                return (
                  <div key={soldier.id} className={`rounded-xl border p-3.5 ${attendanceRowClass(record)}`}>
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                        <SoldierAvatar soldier={soldier} className="h-7 w-7" />
                        {soldier.rank} {soldier.last_name}, {soldier.first_name}
                        <AskedOffTag request={askedOff[soldier.id]} />
                        {isSelfReported && (
                          <span className="rounded-md bg-warn-bg px-2 py-0.5 text-[10px] font-bold tracking-wide text-warn-ink">
                            SELF-REPORTED
                          </span>
                        )}
                        {record?.reason && (
                          <button
                            onClick={() =>
                              setNoteModal({
                                name: `${soldier.rank} ${soldier.last_name}`,
                                reason: record.reason as string,
                              })
                            }
                            title="View comment"
                            className="text-info-ink"
                          >
                            <IconNote className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                      <div className="grid grid-cols-4 gap-1.5 sm:flex">
                        {STATUS_OPTIONS.map((opt) => (
                          <button
                            key={opt.value}
                            onClick={() => toggleStatus(soldier.id, opt.value)}
                            disabled={pending.has(soldier.id)}
                            className={`rounded-md border px-2 py-2 text-[11px] font-bold tracking-wide transition-colors disabled:opacity-50 sm:px-3 ${
                              record?.status === opt.value ? opt.activeClass : 'border-line bg-neutral-bg text-ink-muted'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    {needsReason && (
                      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                        <input
                          placeholder={record?.reason ? 'Add or replace comment' : 'Reason (e.g. traffic, appointment)'}
                          value={reasonDrafts[soldier.id] ?? ''}
                          onChange={(e) => setReasonDrafts((prev) => ({ ...prev, [soldier.id]: e.target.value }))}
                          className="flex-1 rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
                        />
                        <button
                          onClick={() => setStatus(soldier.id, record.status)}
                          disabled={pending.has(soldier.id)}
                          className="rounded-md bg-neutral-bg px-3 py-2 text-xs font-semibold text-neutral-ink disabled:opacity-50"
                        >
                          {pending.has(soldier.id) ? 'Saving...' : 'Save reason'}
                        </button>
                      </div>
                    )}
                  </div>
                )
              })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
        {soldiers.length === 0 && <p className="text-sm text-ink-muted">No active Soldiers on the roster.</p>}
      </div>

      {confirmingCancel && (
        <CancelEventDialog
          event={event}
          onDismiss={() => setConfirmingCancel(false)}
          onCancelled={(updated) => {
            setEvent(updated)
            setConfirmingCancel(false)
          }}
        />
      )}

      {confirmingDelete && (
        <DeleteEventDialog
          event={event}
          onCancel={() => setConfirmingDelete(false)}
          onDeleted={() => {
            refreshPendingCounts()
            navigate('/admin/calendar', { replace: true })
          }}
        />
      )}

      {noteModal && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setNoteModal(null)}
        >
          <div
            className="flex w-full max-w-sm flex-col gap-2.5 rounded-xl border border-line bg-panel p-4 shadow-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="text-sm font-semibold">{noteModal.name}</div>
            <p className="text-sm text-ink-dim">{noteModal.reason}</p>
            <button
              onClick={() => setNoteModal(null)}
              className="self-end rounded-md bg-neutral-bg px-3.5 py-2 text-xs font-bold tracking-wide text-neutral-ink"
            >
              CLOSE
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
