import type { DrillEvent } from '../types/database'

// What to wear, what to bring and the schedule, from the drill letter. Shown to Soldiers
// on their drill page and to admins on the event page. Nothing when none is filled in.
export function DrillDetails({ event }: { event: DrillEvent }) {
  const bring = (event.bring_items ?? '').split('\n').map((l) => l.trim()).filter(Boolean)
  const schedule = (event.schedule ?? '').split('\n').map((l) => l.trim()).filter(Boolean)
  if (!event.uniform && bring.length === 0 && schedule.length === 0) return null

  return (
    <div className="mb-5 flex flex-col gap-3">
      {event.uniform && (
        <div className="rounded-xl border border-line bg-panel p-4">
          <div className="text-[13px] font-semibold tracking-wide text-ink-dim">UNIFORM</div>
          <div className="text-lg font-semibold">{event.uniform}</div>
        </div>
      )}
      {bring.length > 0 && (
        <div className="rounded-xl border border-line bg-panel p-4">
          <div className="mb-2 text-[13px] font-semibold tracking-wide text-ink-dim">WHAT TO BRING</div>
          <ul className="flex flex-col gap-1.5">
            {bring.map((item, i) => (
              <li key={i} className="flex items-start gap-2.5 text-base font-semibold">
                <span className="mt-1.5 h-2 w-2 flex-shrink-0 rounded-full bg-accent" />
                {item}
              </li>
            ))}
          </ul>
        </div>
      )}
      {schedule.length > 0 && (
        <div className="rounded-xl border border-line bg-panel p-4">
          <div className="mb-2 text-[13px] font-semibold tracking-wide text-ink-dim">SCHEDULE</div>
          <div className="flex flex-col gap-1">
            {schedule.map((line, i) => {
              // "0700 First formation" gets its time pulled out; anything else ("SAT") is a day heading.
              const match = line.match(/^(\d{3,4})\s*[-–:]?\s*(.*)$/)
              if (!match) {
                return (
                  <div key={i} className={`font-display text-sm font-semibold uppercase tracking-wide text-accent-soft-ink ${i > 0 ? 'mt-2' : ''}`}>
                    {line}
                  </div>
                )
              }
              return (
                <div key={i} className="flex gap-3 text-sm">
                  <span className="w-11 flex-shrink-0 font-mono font-bold text-ink">{match[1].padStart(4, '0')}</span>
                  <span className="text-ink-dim">{match[2]}</span>
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
