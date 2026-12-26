import type { ReactNode } from 'react'

interface ConfirmDialogProps {
  title: string
  subtitle?: string
  children: ReactNode
  error?: string | null
  confirmLabel: string
  busyLabel: string
  busy: boolean
  disabled?: boolean
  dismissLabel?: string
  onConfirm: () => void
  onDismiss: () => void
}

export function ConfirmDialog({
  title,
  subtitle,
  children,
  error,
  confirmLabel,
  busyLabel,
  busy,
  disabled,
  dismissLabel = 'Cancel',
  onConfirm,
  onDismiss,
}: ConfirmDialogProps) {
  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/50 p-4"
      onClick={() => !busy && onDismiss()}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        aria-describedby="confirm-dialog-body"
        onKeyDown={(e) => e.key === 'Escape' && !busy && onDismiss()}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-xl border border-line bg-panel p-5 shadow-lg"
      >
        <h2 id="confirm-dialog-title" className="text-base font-semibold">
          {title}
        </h2>
        {subtitle && <p className="mt-0.5 text-xs text-ink-muted">{subtitle}</p>}
        <div id="confirm-dialog-body" className="mt-3 text-sm text-ink-dim">
          {children}
        </div>
        {error && <p className="mt-3 text-sm text-bad-ink">{error}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            autoFocus
            onClick={onDismiss}
            disabled={busy}
            className="rounded-md bg-neutral-bg px-4 py-2 text-xs font-bold text-neutral-ink disabled:opacity-50"
          >
            {dismissLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={disabled || busy}
            className="rounded-md border border-bad-border bg-bad-bg px-4 py-2 text-xs font-bold text-bad-ink disabled:opacity-50"
          >
            {busy ? busyLabel : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}
