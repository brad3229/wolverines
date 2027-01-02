import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { getOwnSoldierRecord } from '../../lib/soldiers'
import { listDrillEvents, formatEventDateRange, isEventOpenForCheckIn, militaryTime } from '../../lib/drillEvents'
import { listOwnEditRequests } from '../../lib/editRequests'
import { listOwnSutaRequests } from '../../lib/sutaRequests'
import { getAttendanceHistory, attendanceBadge, listAttendanceForEvent } from '../../lib/attendance'
import type { AttendanceHistoryEntry } from '../../lib/attendance'
import { flagForDate, daysUntil, ETS_WARNING_DAYS, CAC_WARNING_DAYS } from '../../lib/expirations'
import { formatDate, todayLocalDateString } from '../../lib/dates'
import { errorMessage } from '../../lib/errors'
import { useAuth } from '../../hooks/useAuth'
import { DrillReminderPrompt } from '../../components/DrillReminders'
import { InstallCard } from '../../components/InstallApp'
import { CantMakeIt } from '../../components/CantMakeIt'
import { LoadingScreen } from '../../components/LoadingScreen'
import type { Attendance, DrillEvent, Soldier, SutaRequest } from '../../types/database'

function monthDayLabel(dateStr: string) {
  const monthLabel = new Date(`${dateStr}T00:00:00`).toLocaleDateString('en-US', { month: 'short' }).toUpperCase()
  const dayLabel = dateStr.split('-')[2]
  return { monthLabel, dayLabel }
}

export function Dashboard() {
  const { session } = useAuth()
  const [soldier, setSoldier] = useState<Soldier | null>(null)
  const [events, setEvents] = useState<DrillEvent[]>([])
  const [pendingTotal, setPendingTotal] = useState(0)
  const [history, setHistory] = useState<AttendanceHistoryEntry[] | null>(null)
  const [rate, setRate] = useState<number | null>(null)
  const [nextEventRecord, setNextEventRecord] = useState<Attendance | null>(null)
  const [sutaRequests, setSutaRequests] = useState<SutaRequest[]>([])
  const [loading, setLoading] = useState(true)
  const [notLinked, setNotLinked] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)

  useEffect(() => {
    if (!session) return
    setLoading(true)
    setNotLinked(false)
    setLoadError(null)
    getOwnSoldierRecord(session.user.id)
      .then((s) => {
        setSoldier(s)
        Promise.all([
          listDrillEvents(),
          listOwnEditRequests(s.id),
          listOwnSutaRequests(s.id),
          getAttendanceHistory(s.id),
        ])
          .then(([allEvents, editRequests, sutaRequests, attendance]) => {
            const eventData = allEvents.filter((e) => !e.cancelled_at)
            setEvents(eventData)
            setSutaRequests(sutaRequests)
            setPendingTotal(
              editRequests.filter((r) => r.status === 'pending').length +
                sutaRequests.filter((r) => r.status === 'pending').length,
            )
            setHistory(attendance.history)
            setRate(attendance.rate)

            const today = todayLocalDateString()
            const next = eventData.filter((e) => e.end_date >= today)[0]
            if (next) {
              listAttendanceForEvent(next.id)
                .then((records) => {
                  setNextEventRecord(records.find((r) => r.soldier_id === s.id) ?? null)
                  setLoading(false)
                })
                .catch((err) => {
                  setLoadError(errorMessage(err, 'Failed to load dashboard'))
                  setLoading(false)
                })
            } else {
              setLoading(false)
            }
          })
          .catch((err) => {
            setLoadError(errorMessage(err, 'Failed to load dashboard'))
            setLoading(false)
          })
      })
      .catch(() => {
        setNotLinked(true)
        setLoading(false)
      })
  }, [session])

  if (loading) return <LoadingScreen />

  if (notLinked || !soldier) {
    return (
      <div className="mx-auto max-w-[760px]">
        <div className="rounded-xl border border-line bg-panel p-5 text-sm text-ink-muted">
          Your account isn&rsquo;t linked to a Soldier record on the roster yet. Ask an admin to add you to the
          Roster and link your account to it.
        </div>
      </div>
    )
  }

  const today = todayLocalDateString()
  const nextEvent = events.filter((e) => e.end_date >= today)[0]
  const isCurrent = !!nextEvent && isEventOpenForCheckIn(nextEvent)
  const nextEventLabel = isCurrent ? 'CURRENT EVENT' : 'NEXT DRILL'
  const etsFlag = flagForDate(soldier.ets_date, ETS_WARNING_DAYS)
  const cacFlag = flagForDate(soldier.cac_expiration_date, CAC_WARNING_DAYS)

  return (
    <div className="mx-auto max-w-[760px]">
      {loadError && <p className="mb-4 text-sm text-bad-ink">{loadError}</p>}

      <InstallCard />
      <DrillReminderPrompt fullScreen />

      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
        <StatTile
          label={nextEventLabel}
          value={nextEvent ? `${monthDayLabel(nextEvent.event_date).monthLabel} ${monthDayLabel(nextEvent.event_date).dayLabel}` : '—'}
        />
        <StatTile
          label="ATTENDANCE RATE"
          value={rate === null ? '—' : `${rate}%`}
          valueClass={rate === null ? undefined : rate >= 80 ? 'text-good-ink' : rate >= 60 ? 'text-warn-ink' : 'text-bad-ink'}
        />
        <StatTile
          label="PENDING REQUESTS"
          value={String(pendingTotal)}
          valueClass={pendingTotal > 0 ? 'text-warn-ink' : undefined}
        />
      </div>

      {(etsFlag || cacFlag) && (
        <div className="mb-6 flex flex-col gap-1.5 rounded-xl border border-warn-border bg-warn-bg/10 p-4">
          <div className="text-sm font-semibold text-warn-ink">Action needed</div>
          {etsFlag && (
            <p className="text-sm text-ink-dim">
              Your ETS date is {formatDate(soldier.ets_date)} (
              {etsFlag === 'expired' ? 'past due' : `in ${daysUntil(soldier.ets_date)} days`}).
            </p>
          )}
          {cacFlag && soldier.cac_expiration_date && (
            <p className="text-sm text-ink-dim">
              Your CAC {cacFlag === 'expired' ? 'expired' : 'expires'} {formatDate(soldier.cac_expiration_date)} (
              {cacFlag === 'expired'
                ? `${Math.abs(daysUntil(soldier.cac_expiration_date))} days ago`
                : `in ${daysUntil(soldier.cac_expiration_date)} days`}
              ).
            </p>
          )}
        </div>
      )}

      <h2 className="mb-2.5 font-display text-[15px] font-semibold tracking-wide text-ink-dim">{nextEventLabel}</h2>
      {nextEvent ? (
        <Link
          to={`/soldier/calendar/${nextEvent.id}`}
          className="mb-6 flex items-center gap-3.5 rounded-xl border border-line bg-panel p-3.5 transition-colors hover:bg-surface-raised"
        >
          <div className="flex h-[52px] w-[52px] flex-shrink-0 flex-col items-center justify-center rounded-lg bg-info-bg">
            <div className="text-[10px] tracking-wide text-info-ink">{monthDayLabel(nextEvent.event_date).monthLabel}</div>
            <div className="font-display text-lg font-semibold">{monthDayLabel(nextEvent.event_date).dayLabel}</div>
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold">{nextEvent.title}</div>
            <div className="text-xs text-ink-muted">{formatEventDateRange(nextEvent)}</div>
            {(nextEvent.start_time || nextEvent.uniform) && (
              <div className="mt-0.5 text-xs font-semibold text-ink-dim">
                {[nextEvent.start_time && `Report ${militaryTime(nextEvent.start_time)}`, nextEvent.uniform]
                  .filter(Boolean)
                  .join(' · ')}
              </div>
            )}
            {(nextEvent.bring_items || nextEvent.schedule) && (
              <div className="mt-0.5 text-[11px] text-accent-soft-ink">Tap for what to bring and the schedule</div>
            )}
          </div>
          {nextEventRecord ? (
            <span
              className={`flex-shrink-0 rounded-md px-2.5 py-1.5 text-[11px] font-bold tracking-wide ${attendanceBadge(nextEventRecord).className}`}
            >
              {attendanceBadge(nextEventRecord).label}
            </span>
          ) : (
            isEventOpenForCheckIn(nextEvent) && (
              <span className="flex-shrink-0 rounded-md bg-accent px-3 py-1.5 text-[11px] font-bold tracking-wide text-accent-ink">
                CHECK IN
              </span>
            )
          )}
        </Link>
      ) : (
        <p className="mb-6 text-sm text-ink-muted">No upcoming drills scheduled.</p>
      )}
      {nextEvent && (
        <CantMakeIt
          event={nextEvent}
          request={sutaRequests.find((r) => r.drill_event_id === nextEvent.id)}
          record={nextEventRecord}
          className="-mt-3.5 mb-6"
        />
      )}

      <h2 className="mb-2.5 font-display text-[15px] font-semibold tracking-wide text-ink-dim">ATTENDANCE HISTORY</h2>
      {!history ? (
        <p className="text-sm text-ink-muted">Loading...</p>
      ) : history.length === 0 ? (
        <p className="text-sm text-ink-muted">No past drills yet.</p>
      ) : (
        <div className="flex flex-col gap-2">
          {history.slice(0, 10).map(({ event, record }) => {
            const badge = attendanceBadge(record)
            return (
              <div
                key={event.id}
                className="flex items-center justify-between gap-3 rounded-lg border border-line-soft bg-panel px-3 py-2.5"
              >
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium">{event.title}</div>
                  <div className="text-xs text-ink-muted">{formatEventDateRange(event)}</div>
                </div>
                <span
                  className={`flex-shrink-0 rounded-md px-2.5 py-1 text-[10px] font-bold tracking-wide ${badge.className}`}
                >
                  {badge.label}
                </span>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

function StatTile({ label, value, valueClass }: { label: string; value: string; valueClass?: string }) {
  return (
    <div className="rounded-xl border border-line bg-panel p-4">
      <div className="mb-1.5 text-[11px] tracking-wide text-ink-muted">{label}</div>
      <div className={`font-display text-2xl font-semibold sm:text-[30px] ${valueClass ?? ''}`}>{value}</div>
    </div>
  )
}
