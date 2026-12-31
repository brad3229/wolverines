import { useEffect, useState } from 'react'
import { listSoldiers } from '../../lib/soldiers'
import { listDrillEvents, formatEventDateRange } from '../../lib/drillEvents'
import { listAttendanceForEvent, markAttendance, deleteAttendance, attendanceRowClass } from '../../lib/attendance'
import { AttendanceSummary } from '../../components/AttendanceSummary'
import { AskedOffTag } from '../../components/AskedOffTag'
import { useAskedOff } from '../../hooks/useAskedOff'
import { SoldierAvatar } from '../../components/SoldierAvatar'
import { PLATOONS, SQUADS } from '../../components/SoldierForm'
import { IconNote } from '../../components/icons'
import { useAuth } from '../../hooks/useAuth'
import { errorMessage } from '../../lib/errors'
import { notify } from '../../lib/notifications'
import { todayLocalDateString } from '../../lib/dates'
import type { Attendance, AttendanceStatus, DrillEvent, Soldier } from '../../types/database'

const STATUS_OPTIONS: { value: AttendanceStatus; label: string; activeClass: string }[] = [
  { value: 'present', label: 'PRESENT', activeClass: 'bg-good-bg text-good-ink border-good-border' },
  { value: 'late', label: 'LATE', activeClass: 'bg-warn-bg text-warn-ink border-warn-border' },
  { value: 'absent', label: 'ABSENT', activeClass: 'bg-bad-bg text-bad-ink border-transparent' },
  { value: 'excused', label: 'EXCUSED', activeClass: 'bg-info-bg text-info-ink border-transparent' },
]

export function AttendanceHome() {
  const { session } = useAuth()
  const [events, setEvents] = useState<DrillEvent[]>([])
  const [soldiers, setSoldiers] = useState<Soldier[]>([])
  const [eventId, setEventId] = useState('')
  const [records, setRecords] = useState<Record<string, Attendance>>({})
  const [reasonDrafts, setReasonDrafts] = useState<Record<string, string>>({})
  const [pending, setPending] = useState<Set<string>>(new Set())
  const [error, setError] = useState<string | null>(null)
  const [noteModal, setNoteModal] = useState<{ name: string; reason: string } | null>(null)
  const askedOff = useAskedOff(eventId)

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

  useEffect(() => {
    Promise.all([listDrillEvents(), listSoldiers()])
      .then(([eventData, soldierData]) => {
        setEvents(eventData)
        setSoldiers(soldierData.filter((s) => s.status === 'active'))
        const today = todayLocalDateString()
        const defaultEvent =
          eventData.find((e) => !e.cancelled_at && e.event_date <= today && today <= e.end_date) ??
          eventData.find((e) => !e.cancelled_at && e.event_date > today) ??
          eventData[0]
        setEventId(defaultEvent?.id ?? '')
      })
      .catch((err) => setError(errorMessage(err, 'Failed to load attendance')))
  }, [])

  useEffect(() => {
    if (!eventId) return
    listAttendanceForEvent(eventId)
      .then((list) => {
        const map: Record<string, Attendance> = {}
        for (const r of list) map[r.soldier_id] = r
        setRecords(map)
      })
      .catch((err) => setError(errorMessage(err, 'Failed to load attendance records')))
  }, [eventId])

  async function writeStatus(soldierId: string, status: AttendanceStatus) {
    if (!eventId || !session) throw new Error('Missing event or session')
    const reason = status === 'late' || status === 'excused' ? reasonDrafts[soldierId] ?? records[soldierId]?.reason ?? '' : null
    return markAttendance({
      drillEventId: eventId,
      soldierId,
      status,
      reason,
      markedBy: session.user.id,
      confirmed: true,
    })
  }

  async function saveReason(soldierId: string, status: AttendanceStatus) {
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
          const currentEvent = events.find((e) => e.id === eventId)
          notify({
            profileId: targetSoldier?.profile_id,
            title: 'Check-in confirmed',
            body: `${currentEvent?.title ?? 'Drill'} — marked ${status}`,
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

  return (
    <div className="mx-auto max-w-[760px]">
      {error && <p className="mb-4 text-sm text-bad-ink">{error}</p>}

      {events.length === 0 ? (
        <p className="text-sm text-ink-muted">No drill events scheduled yet.</p>
      ) : (
        <>
          <select
            value={eventId}
            onChange={(e) => setEventId(e.target.value)}
            className="mb-5 w-full rounded-lg border border-line bg-panel px-3 py-2.5 text-sm text-ink focus:border-accent focus:outline-none"
          >
            {events.map((event) => (
              <option key={event.id} value={event.id}>
                {event.title} — {formatEventDateRange(event)}{event.cancelled_at ? ' (cancelled)' : ''}
              </option>
            ))}
          </select>

          <AttendanceSummary soldiers={soldiers} records={records} />

          <div className="flex flex-col gap-8">
            {platoonGroups.map((pGroup) => (
              <div key={pGroup.platoon ?? 'unassigned'}>
                <h1 className="mb-3 font-display text-2xl font-bold tracking-wide text-ink">
                  {pGroup.platoon ?? 'UNASSIGNED'}
                </h1>
                <div className="flex flex-col gap-4">
                  {pGroup.squadGroups.map((group) => (
                    <div key={group.squad ?? 'unassigned'}>
                      <h2 className="mb-2 font-display text-[15px] font-semibold tracking-wide text-ink-muted">
                        {group.squad ?? 'UNASSIGNED'} ({group.soldiers.length})
                      </h2>
                      <div className="flex flex-col gap-2">
                        {group.soldiers.map((soldier) => {
                    const record = records[soldier.id]
                    const status = record?.status
                    const isSelfReported =
                      !!record && !record.confirmed_by && (status === 'present' || status === 'late')
                    const needsReason = status === 'late' || status === 'excused'
                    return (
                      <div
                        key={soldier.id}
                        className={`flex flex-col gap-2.5 rounded-xl border p-3.5 ${attendanceRowClass(record)}`}
                      >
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
                        <div className="grid grid-cols-4 gap-1.5">
                          {STATUS_OPTIONS.map((opt) => (
                            <button
                              key={opt.value}
                              onClick={() => toggleStatus(soldier.id, opt.value)}
                              disabled={pending.has(soldier.id)}
                              className={`rounded-md border px-1 py-2.5 text-center text-[10px] font-bold tracking-wide transition-colors disabled:opacity-50 ${
                                status === opt.value ? opt.activeClass : 'border-line bg-neutral-bg text-ink-muted'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                        {needsReason && record && (
                          <div className="flex flex-col gap-2 sm:flex-row">
                            <input
                              placeholder={record.reason ? 'Add or replace comment' : 'Reason (e.g. traffic, appointment)'}
                              value={reasonDrafts[soldier.id] ?? ''}
                              onChange={(e) => setReasonDrafts((prev) => ({ ...prev, [soldier.id]: e.target.value }))}
                              className="flex-1 rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
                            />
                            <button
                              onClick={() => saveReason(soldier.id, status)}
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
        </>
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
