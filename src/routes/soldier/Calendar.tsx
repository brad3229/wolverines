import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { listDrillEvents, isEventOpenForCheckIn, formatEventDateRange, googleMapsUrl, militaryTime } from '../../lib/drillEvents'
import { getOwnSoldierRecord } from '../../lib/soldiers'
import { listAttendanceForSoldier, attendanceBadge } from '../../lib/attendance'
import { errorMessage } from '../../lib/errors'
import { todayLocalDateString } from '../../lib/dates'
import { useAuth } from '../../hooks/useAuth'
import { IconMapPin } from '../../components/icons'
import type { Attendance, DrillEvent } from '../../types/database'

function monthDayLabel(dateStr: string) {
  const monthLabel = new Date(`${dateStr}T00:00:00`).toLocaleDateString('en-US', { month: 'short' }).toUpperCase()
  const dayLabel = dateStr.split('-')[2]
  return { monthLabel, dayLabel }
}

export function SoldierCalendar() {
  const { session } = useAuth()
  const [events, setEvents] = useState<DrillEvent[]>([])
  const [records, setRecords] = useState<Record<string, Attendance>>({})
  const [loadError, setLoadError] = useState<string | null>(null)

  useEffect(() => {
    if (!session) return
    setLoadError(null)
    listDrillEvents()
      .then(setEvents)
      .catch((err) => setLoadError(errorMessage(err, 'Failed to load calendar')))
    getOwnSoldierRecord(session.user.id)
      .then((soldier) => {
        listAttendanceForSoldier(soldier.id).then((list) => {
          const map: Record<string, Attendance> = {}
          for (const r of list) map[r.drill_event_id] = r
          setRecords(map)
        })
      })
      .catch(() => {
        // Not linked to a Soldier record -- the calendar still works, it just won't
        // show attendance badges on each event; nothing to surface here.
      })
  }, [session])

  const today = todayLocalDateString()
  const upcoming = events.filter((e) => e.end_date >= today)

  return (
    <div className="mx-auto max-w-[760px]">
      {loadError && <p className="mb-4 text-sm text-bad-ink">{loadError}</p>}
      <div className="flex flex-col gap-2">
        {upcoming.map((event) => {
          const { monthLabel, dayLabel } = monthDayLabel(event.event_date)
          const record = records[event.id]
          return (
            <Link
              key={event.id}
              to={`/soldier/calendar/${event.id}`}
              className="flex items-center gap-3.5 rounded-xl border border-line bg-panel p-3.5 transition-colors hover:bg-surface-raised"
            >
              <div className="flex h-[52px] w-[52px] flex-shrink-0 flex-col items-center justify-center rounded-lg bg-info-bg">
                <div className="text-[10px] tracking-wide text-info-ink">{monthLabel}</div>
                <div className="font-display text-lg font-semibold">{dayLabel}</div>
              </div>
              <div className="min-w-0 flex-1">
                <p className={`text-sm font-semibold ${event.cancelled_at ? 'text-ink-muted line-through' : ''}`}>{event.title}</p>
                <p className="text-xs text-ink-muted">
                  {formatEventDateRange(event)}
                  {event.start_time ? ` · ${militaryTime(event.start_time)}` : ''}
                  {event.location && ' · '}
                  {event.location && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault()
                        e.stopPropagation()
                        window.open(googleMapsUrl(event.location!), '_blank', 'noopener,noreferrer')
                      }}
                      className="inline-flex items-center gap-1 align-text-bottom font-semibold text-accent-soft-ink hover:underline"
                    >
                      <IconMapPin className="h-3 w-3" />
                      {event.location}
                    </button>
                  )}
                </p>
              </div>
              {event.cancelled_at ? (
                <span className="flex-shrink-0 rounded-md bg-bad-bg px-2.5 py-1.5 text-[11px] font-bold tracking-wide text-bad-ink">
                  CANCELLED
                </span>
              ) : record ? (
                <span
                  className={`flex-shrink-0 rounded-md px-2.5 py-1.5 text-[11px] font-bold tracking-wide ${attendanceBadge(record).className}`}
                >
                  {attendanceBadge(record).label}
                </span>
              ) : isEventOpenForCheckIn(event) ? (
                <span className="flex-shrink-0 rounded-md bg-accent px-3 py-1.5 text-[11px] font-bold tracking-wide text-accent-ink">
                  CHECK IN
                </span>
              ) : (
                <span className="flex-shrink-0 text-xs font-semibold text-accent-soft-ink">Details &rarr;</span>
              )}
            </Link>
          )
        })}
        {upcoming.length === 0 && <p className="text-sm text-ink-muted">No upcoming drills scheduled.</p>}
      </div>
    </div>
  )
}
