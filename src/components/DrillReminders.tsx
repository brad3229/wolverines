import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { usePushReminders } from '../hooks/usePushReminders'
import { remindersTurnedOff } from '../lib/pushNotifications'
import { isInstalled, isIos } from '../lib/install'
import { getRequestAlerts, setRequestAlerts } from '../lib/notifications'
import { errorMessage } from '../lib/errors'
import { useAuth } from '../hooks/useAuth'
import { Switch } from './Switch'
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

function RequestAlertSetting({ profileId }: { profileId: string }) {
  const [on, setOn] = useState<boolean | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    getRequestAlerts(profileId)
      .then((value) => active && setOn(value))
      .catch((err) => active && setError(errorMessage(err, 'Failed to load this setting')))
    return () => {
      active = false
    }
  }, [profileId])

  async function toggle() {
    setError(null)
    setBusy(true)
    try {
      await setRequestAlerts(profileId, !on)
      setOn(!on)
    } catch (err) {
      setError(errorMessage(err, 'Failed to save'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mt-3.5 flex items-center justify-between gap-3 border-t border-line pt-3.5">
      <div className="min-w-0">
        <div className="text-sm font-medium">New requests</div>
        <div className="mt-0.5 text-[11px] text-ink-muted">
          When a Soldier sends a SUTA, pay, gear or profile request.
        </div>
        {error && <div className="mt-1 text-[11px] text-bad-ink">{error}</div>}
      </div>
      <Switch on={on === true} disabled={busy || on === null} label="New requests" onToggle={toggle} />
    </div>
  )
}

// The on/off switches on the Profile (soldier) and Security (admin) pages.
export function DrillReminderSetting() {
  const { session, role } = useAuth()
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
    <>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="text-sm font-medium">Notifications on this device</div>
          <div className="mt-0.5 text-[11px] text-ink-muted">
            {role === 'admin' ? 'Drill reminders, 7 days ahead.' : 'Drill reminders and updates on your requests.'}
          </div>
          {error && <div className="mt-1 text-[11px] text-bad-ink">{error}</div>}
        </div>
        <Switch on={on} disabled={busy || status === 'loading'} label="Notifications on this device" onToggle={toggle} />
      </div>
      {on && role === 'admin' && session && <RequestAlertSetting profileId={session.user.id} />}
    </>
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
        <div className="text-sm font-semibold">Turn on notifications</div>
        <div className="mt-0.5 text-xs text-ink-muted">
          {install
            ? 'In Safari, tap Share, then Add to Home Screen. Open ATLAS from the new icon to turn on notifications.'
            : 'Know about drills and requests without opening ATLAS.'}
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
