import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { listDrillEvents, createDrillEvent, EVENT_TYPE_LABEL, formatEventDateRange, googleMapsUrl, lastDrillWithDetails, militaryTime } from '../../lib/drillEvents'
import { EventForm, eventFormValuesToPayload } from '../../components/EventForm'
import { errorMessage } from '../../lib/errors'
import { todayLocalDateString } from '../../lib/dates'
import { IconMapPin } from '../../components/icons'
import type { DrillEvent } from '../../types/database'

function monthDayLabel(dateStr: string) {
  const monthLabel = new Date(`${dateStr}T00:00:00`).toLocaleDateString('en-US', { month: 'short' }).toUpperCase()
  const dayLabel = dateStr.split('-')[2]
  return { monthLabel, dayLabel }
}

export function Calendar() {
  const [events, setEvents] = useState<DrillEvent[]>([])
  const [showForm, setShowForm] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)

  function refresh() {
    setLoadError(null)
    listDrillEvents()
      .then(setEvents)
      .catch((err) => setLoadError(errorMessage(err, 'Failed to load calendar')))
  }

  useEffect(refresh, [])

  const { todayEvents, upcomingEvents, pastEvents } = useMemo(() => {
    const today = todayLocalDateString()
    return {
      todayEvents: events.filter((e) => e.event_date <= today && today <= e.end_date),
      upcomingEvents: events.filter((e) => e.event_date > today),
      pastEvents: [...events.filter((e) => e.end_date < today)].reverse(),
    }
  }, [events])

  return (
    <div className="mx-auto max-w-[760px]">
      <div className="mb-4 flex justify-end sm:mb-5">
        <button
          onClick={() => setShowForm((v) => !v)}
          className="rounded-md bg-accent px-4 py-2 text-xs font-bold tracking-wide text-accent-ink"
        >
          {showForm ? 'CANCEL' : '+ NEW EVENT'}
        </button>
      </div>

      {loadError && <p className="mb-4 text-sm text-bad-ink">{loadError}</p>}

      {showForm && (
        <div className="mb-6 rounded-xl border border-line bg-panel p-4 sm:p-6">
          <EventForm
            submitLabel="Create Event"
            copySource={lastDrillWithDetails(events)}
            onSubmit={async (values) => {
              await createDrillEvent(eventFormValuesToPayload(values))
              setShowForm(false)
              refresh()
            }}
          />
        </div>
      )}

      {todayEvents.length > 0 && <EventGroup title="Today" events={todayEvents} highlightToday />}
      {upcomingEvents.length > 0 && <EventGroup title="Upcoming" events={upcomingEvents} />}
      {pastEvents.length > 0 && <EventGroup title="Past" events={pastEvents} muted />}
      {events.length === 0 && <p className="text-sm text-ink-muted">No drill events scheduled yet.</p>}
    </div>
  )
}

function EventGroup({
  title,
  events,
  muted,
  highlightToday,
}: {
  title: string
  events: DrillEvent[]
  muted?: boolean
  highlightToday?: boolean
}) {
  return (
    <div className="mb-6">
      <h2 className="mb-2.5 font-display text-[13px] font-semibold uppercase tracking-wide text-ink-muted">{title}</h2>
      <div className="flex flex-col gap-2">
        {events.map((event) => {
          const { monthLabel, dayLabel } = monthDayLabel(event.event_date)
          return (
            <Link
              key={event.id}
              to={`/admin/calendar/${event.id}`}
              className={`flex items-center gap-3.5 rounded-xl border border-line bg-panel p-3.5 transition-colors hover:bg-surface-raised ${
                muted ? 'opacity-70' : ''
              }`}
            >
              <div className="flex h-[52px] w-[52px] flex-shrink-0 flex-col items-center justify-center rounded-lg bg-info-bg">
                <div className="text-[10px] tracking-wide text-info-ink">{monthLabel}</div>
                <div className="font-display text-lg font-semibold">{dayLabel}</div>
              </div>
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                  <span className={event.cancelled_at ? 'text-ink-muted line-through' : ''}>{event.title}</span>
                  <span className="rounded-md bg-neutral-bg px-2 py-0.5 text-[10px] font-bold tracking-wide text-neutral-ink">
                    {EVENT_TYPE_LABEL[event.event_type]}
                  </span>
                  {event.cancelled_at && (
                    <span className="rounded-md bg-bad-bg px-2 py-0.5 text-[10px] font-bold tracking-wide text-bad-ink">
                      CANCELLED
                    </span>
                  )}
                  {highlightToday && !event.cancelled_at && (
                    <span className="rounded-md bg-accent-soft px-2 py-0.5 text-[10px] font-bold tracking-wide text-accent-soft-ink">
                      TODAY
                    </span>
                  )}
                </p>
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
              <span className="flex-shrink-0 text-xs font-semibold text-accent-soft-ink">Manage &rarr;</span>
            </Link>
          )
        })}
      </div>
    </div>
  )
}
