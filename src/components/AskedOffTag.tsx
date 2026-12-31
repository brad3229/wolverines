import type { SutaRequest } from '../types/database'

// Shows whether a Soldier asked off this drill (see useAskedOff).
export function AskedOffTag({ request }: { request: SutaRequest | undefined }) {
  if (!request) return null
  const { label, className } =
    request.status === 'approved'
      ? request.request_type === 'present_at_alt_location'
        ? { label: 'AT OTHER LOCATION', className: 'bg-info-bg text-info-ink' }
        : { label: 'APPROVED OFF', className: 'bg-info-bg text-info-ink' }
      : request.status === 'denied'
        ? { label: 'ASKED OFF · DENIED', className: 'bg-bad-bg text-bad-ink' }
        : request.correction_notes
          ? { label: 'ASKED OFF · NEEDS FIX', className: 'bg-warn-bg text-warn-ink' }
          : { label: 'ASKED OFF · PENDING', className: 'bg-warn-bg text-warn-ink' }
  return (
    <span title={request.reason} className={`rounded-md px-2 py-0.5 text-[10px] font-bold tracking-wide ${className}`}>
      {label}
    </span>
  )
}
