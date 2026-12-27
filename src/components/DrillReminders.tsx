import { useState } from 'react'
import { createPortal } from 'react-dom'
import { usePushReminders } from '../hooks/usePushReminders'
import { remindersTurnedOff } from '../lib/pushNotifications'
import { isInstalled, isIos } from '../lib/install'
import { IconBell } from './icons'

const DISMISSED_KEY = 'atlas.reminderPromptDismissed'

function readDismissed(): boolean {
  try {
    return localStorage.getItem(DISMISSED_KEY) === '1'
  } catch {
    return false
  }
}

// iPhones and iPads only offer push to apps opened from the home screen.
function needsHomeScreenInstall(): boolean {
  return isIos() && !isInstalled()
}

// The on/off switch on the Profile (soldier) and Security (admin) pages.
export function DrillReminderSetting() {
  const { status, busy, error, toggle } = usePushReminders()
  const on = status === 'subscribed'

  if (status === 'unsupported') {
    return (
      <p className="text-sm text-ink-muted">
        Push notifications aren&rsquo;t supported in this browser. Install ATLAS to your home screen to enable them.
      </p>
    )
  }
  if (status === 'denied') {
    return (
      <p className="text-sm text-ink-muted">
        Notifications are blocked. Enable them in your device settings for this site, then return here.
      </p>
    )
  }
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0">
        <div className="text-sm font-medium">Drill reminders</div>
        <div className="mt-0.5 text-[11px] text-ink-muted">Get notified 7 days before upcoming drills.</div>
        {error && <div className="mt-1 text-[11px] text-bad-ink">{error}</div>}
      </div>
      <button
        type="button"
        onClick={toggle}
        disabled={busy || status === 'loading'}
        role="switch"
        aria-checked={on}
        aria-label="Drill reminders"
        className={`relative h-7 w-12 flex-shrink-0 rounded-full transition-colors duration-200 disabled:opacity-50 ${
          on ? 'bg-accent' : 'bg-line'
        }`}
      >
        {/* left is required: without it Safari starts the knob from the
            button's center, and the slide pushes it out of the track. */}
        <span
          className={`absolute left-0.5 top-0.5 h-6 w-6 rounded-full bg-white shadow transition-transform duration-200 ${
            on ? 'translate-x-5' : 'translate-x-0'
          }`}
        />
      </button>
    </div>
  )
}

// Dashboard nudge, shown only to people who could turn reminders on and
// haven't said no. With `fullScreen`, it takes over the screen in the installed
// app, where people who don't read cards will still see it.
export function DrillReminderPrompt({ fullScreen = false }: { fullScreen?: boolean }) {
  const { status, busy, error, toggle } = usePushReminders()
  const [dismissed, setDismissed] = useState(readDismissed)

  const install = status === 'unsupported' && needsHomeScreenInstall()
  if (dismissed || remindersTurnedOff() || (status !== 'unsubscribed' && !install)) return null

  function dismiss() {
    try {
      localStorage.setItem(DISMISSED_KEY, '1')
    } catch {
      // Not remembered, but still hidden for now.
    }
    setDismissed(true)
  }

  if (fullScreen && isInstalled()) {
    return createPortal(
      <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-surface px-6 text-center">
        <IconBell className="mb-6 h-20 w-20 text-accent-soft-ink" />
        <h2 className="mb-10 font-display text-4xl font-semibold">Don&rsquo;t miss drill</h2>
        <button
          type="button"
          onClick={toggle}
          disabled={busy}
          className="w-full max-w-sm rounded-xl bg-accent px-4 py-5 text-xl font-bold tracking-wide text-accent-ink disabled:opacity-50"
        >
          {busy ? 'TURNING ON...' : 'TURN ON REMINDERS'}
        </button>
        {error && <p className="mt-4 text-sm text-bad-ink">{error}</p>}
        <button
          type="button"
          onClick={dismiss}
          className="mt-5 px-4 py-2 text-sm font-semibold text-ink-muted underline underline-offset-2"
        >
          Not now
        </button>
      </div>,
      document.body,
    )
  }

  return (
    <div className="mb-6 flex flex-wrap items-center gap-x-3.5 gap-y-3 rounded-xl border border-line bg-panel p-4">
      <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent-soft-ink">
        <IconBell className="h-5 w-5" />
      </div>
      <div className="min-w-0 flex-1 basis-52">
        <div className="text-sm font-semibold">Get drill reminders</div>
        <div className="mt-0.5 text-xs text-ink-muted">
          {install
            ? 'In Safari, tap Share, then Add to Home Screen. Open ATLAS from the new icon to turn on reminders.'
            : 'Get a notification on this device 7 days before each drill.'}
        </div>
        {error && <div className="mt-1 text-xs text-bad-ink">{error}</div>}
      </div>
      <div className="ml-auto flex items-center gap-2">
        <button
          type="button"
          onClick={dismiss}
          className="rounded-md px-3 py-2 text-xs font-semibold text-ink-muted transition-colors hover:text-ink"
        >
          {install ? 'Dismiss' : 'Not now'}
        </button>
        {!install && (
          <button
            type="button"
            onClick={toggle}
            disabled={busy}
            className="rounded-md bg-accent px-4 py-2 text-xs font-bold text-accent-ink disabled:opacity-50"
          >
            {busy ? 'Turning on...' : 'Turn on'}
          </button>
        )}
      </div>
    </div>
  )
}
