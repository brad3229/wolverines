import { useEffect, useState } from 'react'
import { listSoldiers } from '../../lib/soldiers'
import { listDrillEvents, formatEventDateRange } from '../../lib/drillEvents'
import {
  listSutaRequests,
  reviewSutaRequest,
  markMakeupComplete,
  sendSutaRequestBackForCorrection,
  formatMakeupDateRange,
  SUTA_REQUEST_TYPE_LABEL,
  SUTA_DUTY_LOCATION_LABEL,
} from '../../lib/sutaRequests'
import { useAuth } from '../../hooks/useAuth'
import { useFormerSoldierLabel } from '../../hooks/useFormerSoldierLabel'
import { errorMessage } from '../../lib/errors'
import { notify } from '../../lib/notifications'
import { LoadingScreen } from '../../components/LoadingScreen'
import { SoldierAvatar } from '../../components/SoldierAvatar'
import { todayLocalDateString } from '../../lib/dates'
import type { DrillEvent, Soldier, SutaRequest } from '../../types/database'

export function Suta() {
  const { session, refreshPendingCounts } = useAuth()
  const formerLabel = useFormerSoldierLabel()
  const [requests, setRequests] = useState<SutaRequest[]>([])
  const [soldiers, setSoldiers] = useState<Soldier[]>([])
  const [events, setEvents] = useState<DrillEvent[]>([])
  const [makeupDrafts, setMakeupDrafts] = useState<Record<string, string>>({})
  const [correctionDrafts, setCorrectionDrafts] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  function refresh() {
    setLoading(true)
    setError(null)
    Promise.all([listSutaRequests(), listSoldiers(), listDrillEvents()])
      .then(([r, s, e]) => {
        setRequests(r)
        setSoldiers(s)
        setEvents(e)
        setLoading(false)
      })
      .catch((err) => {
        setError(errorMessage(err, 'Failed to load SUTA requests'))
        setLoading(false)
      })
  }

  useEffect(refresh, [])

  const soldierFor = (id: string) => soldiers.find((s) => s.id === id) ?? null
  const soldierLabel = (id: string) => {
    const s = soldierFor(id)
    return s ? `${s.rank} ${s.last_name}, ${s.first_name}` : (formerLabel(id) ?? 'Unknown Soldier')
  }
  const eventLabel = (id: string) => {
    const e = events.find((e) => e.id === id)
    return e ? `${e.title} — ${formatEventDateRange(e)}${e.cancelled_at ? ' (cancelled)' : ''}` : 'Unknown event'
  }

  async function handlePreview(request: SutaRequest) {
    const soldier = soldiers.find((s) => s.id === request.soldier_id)
    const event = events.find((e) => e.id === request.drill_event_id)
    if (!soldier || !event) return
    try {
      const { fillSutaCertificate, previewPdf } = await import('../../lib/pdfForms')
      const bytes = await fillSutaCertificate(soldier, request, event)
      previewPdf(bytes)
    } catch (err) {
      setError(errorMessage(err, 'Failed to generate form'))
    }
  }

  async function handleReview(request: SutaRequest, approve: boolean) {
    if (!session) return
    try {
      await reviewSutaRequest({ id: request.id, approve, reviewedBy: session.user.id })
      const soldier = soldiers.find((s) => s.id === request.soldier_id)
      notify({
        profileId: soldier?.profile_id,
        title: approve ? 'SUTA request approved' : 'SUTA request denied',
        body: `${eventLabel(request.drill_event_id)}${
          !approve
            ? ''
            : request.request_type === 'present_at_alt_location'
              ? ' — a make-up is still required.'
              : " — you're marked excused for that drill. A make-up is still required."
        }`,
        link: '/soldier/suta',
      })
      refresh()
      refreshPendingCounts()
    } catch (err) {
      setError(errorMessage(err, 'Failed to review request'))
    }
  }

  async function handleSendBack(request: SutaRequest) {
    const notes = correctionDrafts[request.id]?.trim()
    if (!notes) return
    try {
      await sendSutaRequestBackForCorrection({ id: request.id, notes })
      const soldier = soldiers.find((s) => s.id === request.soldier_id)
      notify({
        profileId: soldier?.profile_id,
        title: 'SUTA request needs corrections',
        body: notes,
        link: '/soldier/suta',
      })
      setCorrectionDrafts((prev) => ({ ...prev, [request.id]: '' }))
      refresh()
      refreshPendingCounts()
    } catch (err) {
      setError(errorMessage(err, 'Failed to send request back'))
    }
  }

  async function handleMakeupComplete(request: SutaRequest) {
    try {
      await markMakeupComplete({ id: request.id, notes: makeupDrafts[request.id] ?? '' })
      const soldier = soldiers.find((s) => s.id === request.soldier_id)
      notify({
        profileId: soldier?.profile_id,
        title: 'SUTA make-up marked complete',
        body: eventLabel(request.drill_event_id),
        link: '/soldier/suta',
      })
      refresh()
    } catch (err) {
      setError(errorMessage(err, 'Failed to mark make-up complete'))
    }
  }

  if (loading) return <LoadingScreen />

  const today = todayLocalDateString()
  const isOverdue = (r: SutaRequest) => {
    const cutoff = r.requested_makeup_end_date || r.requested_makeup_date
    return !!cutoff && cutoff < today
  }

  const pendingReview = requests.filter((r) => r.status === 'pending' && !r.correction_notes)
  const needsCorrection = requests.filter((r) => !!r.correction_notes)
  const awaitingMakeup = requests
    .filter((r) => r.status === 'approved' && r.makeup_status === 'pending')
    .sort((a, b) => Number(isOverdue(b)) - Number(isOverdue(a)))
  const history = requests.filter(
    (r) => r.status === 'denied' || (r.status === 'approved' && r.makeup_status === 'completed'),
  )

  return (
    <div className="mx-auto max-w-[760px]">
      {error && <p className="mb-4 text-sm text-bad-ink">{error}</p>}

      <h2 className="mb-2.5 font-display text-[15px] font-semibold tracking-wide text-ink-dim">PENDING REVIEW</h2>
      {pendingReview.length === 0 ? (
        <p className="mb-6 text-sm text-ink-muted">No pending requests.</p>
      ) : (
        <div className="mb-7 flex flex-col gap-2">
          {pendingReview.map((r) => (
            <div key={r.id} className="rounded-xl border border-line bg-panel p-3.5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-[200px] flex-1">
                  <div className="flex items-center gap-2 text-sm font-semibold">
                    {soldierFor(r.soldier_id) && <SoldierAvatar soldier={soldierFor(r.soldier_id)!} className="h-6 w-6" />}
                    {soldierLabel(r.soldier_id)}
                  </div>
                  <div className="text-xs text-ink-muted">{eventLabel(r.drill_event_id)}</div>
                  {r.request_type && (
                    <div className="text-xs text-ink-muted">{SUTA_REQUEST_TYPE_LABEL[r.request_type]}</div>
                  )}
                  {r.duty_location && (
                    <div className="text-xs text-ink-muted">{SUTA_DUTY_LOCATION_LABEL[r.duty_location]}</div>
                  )}
                  {r.duty_unit && <div className="text-xs text-ink-muted">Unit: {r.duty_unit}</div>}
                  <div className="mt-1 text-xs italic text-ink-dim">&ldquo;{r.reason}&rdquo;</div>
                  <div className="mt-1 text-xs text-ink-dim">
                    Planned make-up: {r.requested_makeup_date ? formatMakeupDateRange(r) : 'Not sure yet'}
                  </div>
                </div>
                <div className="flex flex-shrink-0 gap-2">
                  <button
                    onClick={() => handlePreview(r)}
                    className="rounded-md bg-neutral-bg px-3 py-1.5 text-[11px] font-bold tracking-wide text-neutral-ink"
                  >
                    PREVIEW FORM
                  </button>
                  <button
                    onClick={() => handleReview(r, true)}
                    className="rounded-md bg-good-bg px-3 py-1.5 text-[11px] font-bold tracking-wide text-good-ink"
                  >
                    APPROVE
                  </button>
                  <button
                    onClick={() => handleReview(r, false)}
                    className="rounded-md bg-bad-bg px-3 py-1.5 text-[11px] font-bold tracking-wide text-bad-ink"
                  >
                    DENY
                  </button>
                </div>
              </div>
              <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                <input
                  placeholder="What needs to be corrected?"
                  value={correctionDrafts[r.id] ?? ''}
                  onChange={(e) => setCorrectionDrafts((prev) => ({ ...prev, [r.id]: e.target.value }))}
                  className="flex-1 rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
                />
                <button
                  onClick={() => handleSendBack(r)}
                  disabled={!correctionDrafts[r.id]?.trim()}
                  className="flex-shrink-0 rounded-md bg-warn-bg px-3.5 py-2 text-[11px] font-bold tracking-wide text-warn-ink disabled:opacity-50"
                >
                  SEND BACK FOR CORRECTION
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <h2 className="mb-2.5 font-display text-[15px] font-semibold tracking-wide text-ink-dim">NEEDS CORRECTION</h2>
      {needsCorrection.length === 0 ? (
        <p className="mb-6 text-sm text-ink-muted">Nothing waiting on a Soldier correction.</p>
      ) : (
        <div className="mb-7 flex flex-col gap-2">
          {needsCorrection.map((r) => (
            <div key={r.id} className="rounded-xl border border-warn-border bg-warn-bg/10 p-3.5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-[200px] flex-1">
                  <div className="flex items-center gap-2 text-sm font-semibold">
                    {soldierFor(r.soldier_id) && <SoldierAvatar soldier={soldierFor(r.soldier_id)!} className="h-6 w-6" />}
                    {soldierLabel(r.soldier_id)}
                  </div>
                  <div className="text-xs text-ink-muted">{eventLabel(r.drill_event_id)}</div>
                  <div className="mt-1 text-xs italic text-ink-dim">&ldquo;{r.reason}&rdquo;</div>
                  {r.correction_notes && (
                    <div className="mt-1.5 text-xs text-warn-ink">Sent back: {r.correction_notes}</div>
                  )}
                </div>
                <button
                  onClick={() => handlePreview(r)}
                  className="flex-shrink-0 rounded-md bg-neutral-bg px-3 py-1.5 text-[11px] font-bold tracking-wide text-neutral-ink"
                >
                  PREVIEW FORM
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <h2 className="mb-2.5 font-display text-[15px] font-semibold tracking-wide text-ink-dim">AWAITING MAKE-UP</h2>
      {awaitingMakeup.length === 0 ? (
        <p className="mb-6 text-sm text-ink-muted">Nothing awaiting a make-up.</p>
      ) : (
        <div className="mb-7 flex flex-col gap-2">
          {awaitingMakeup.map((r) => (
            <div key={r.id} className="rounded-xl border border-line bg-panel p-3.5">
              <div className="mb-2.5 flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    {soldierFor(r.soldier_id) && <SoldierAvatar soldier={soldierFor(r.soldier_id)!} className="h-6 w-6" />}
                    <span className="text-sm font-semibold">{soldierLabel(r.soldier_id)}</span>
                    {isOverdue(r) && (
                      <span className="rounded-md bg-bad-bg px-2 py-0.5 text-[10px] font-bold tracking-wide text-bad-ink">
                        OVERDUE
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-ink-muted">Missed: {eventLabel(r.drill_event_id)}</div>
                  <div className="mt-0.5 text-xs text-ink-dim">
                    Planned make-up: {r.requested_makeup_date ? formatMakeupDateRange(r) : 'Not sure yet'}
                  </div>
                </div>
                <button
                  onClick={() => handlePreview(r)}
                  className="flex-shrink-0 rounded-md bg-neutral-bg px-3 py-1.5 text-[11px] font-bold tracking-wide text-neutral-ink"
                >
                  PREVIEW FORM
                </button>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  placeholder="Make-up notes (e.g. made up at Sept 6 drill)"
                  value={makeupDrafts[r.id] ?? ''}
                  onChange={(e) => setMakeupDrafts((prev) => ({ ...prev, [r.id]: e.target.value }))}
                  className="flex-1 rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
                />
                <button
                  onClick={() => handleMakeupComplete(r)}
                  className="flex-shrink-0 rounded-md bg-good-bg px-3.5 py-2 text-[11px] font-bold tracking-wide text-good-ink"
                >
                  MARK COMPLETE
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <h2 className="mb-2.5 font-display text-[15px] font-semibold tracking-wide text-ink-dim">HISTORY</h2>
      {history.length === 0 ? (
        <p className="text-sm text-ink-muted">No resolved requests yet.</p>
      ) : (
        <div className="flex flex-col gap-2">
          {history.map((r) => (
            <div key={r.id} className="rounded-xl border border-line bg-panel p-3.5 opacity-70">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-[200px] flex-1">
                  <div className="flex items-center gap-2 text-sm font-semibold">
                    {soldierFor(r.soldier_id) && <SoldierAvatar soldier={soldierFor(r.soldier_id)!} className="h-6 w-6" />}
                    {soldierLabel(r.soldier_id)}
                  </div>
                  <div className="text-xs text-ink-muted">{eventLabel(r.drill_event_id)}</div>
                  {r.makeup_notes && <div className="mt-1 text-xs text-ink-dim">Make-up: {r.makeup_notes}</div>}
                </div>
                <div className="flex flex-shrink-0 items-center gap-2">
                  <button
                    onClick={() => handlePreview(r)}
                    className="rounded-md bg-neutral-bg px-3 py-1.5 text-[11px] font-bold tracking-wide text-neutral-ink"
                  >
                    PREVIEW FORM
                  </button>
                  <span
                    className={`rounded-md px-2.5 py-1 text-[10px] font-bold tracking-wide ${
                      r.status === 'denied' ? 'bg-bad-bg text-bad-ink' : 'bg-good-bg text-good-ink'
                    }`}
                  >
                    {r.status === 'denied' ? 'DENIED' : 'MAKE-UP COMPLETE'}
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
