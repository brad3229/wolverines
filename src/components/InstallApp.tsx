import { useState, useSyncExternalStore } from 'react'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { canInstall, canPromptInstall, isIos, promptInstall, subscribeInstallPrompt } from '../lib/install'

// Putting ATLAS on the home screen. Android's Chrome (and Samsung's browser) can do it
// with one tap; iPhones only install from Safari's Share menu, so they get picture steps.

const BIG_BUTTON =
  'w-full rounded-xl bg-accent px-4 py-5 text-xl font-bold tracking-wide text-accent-ink transition-opacity disabled:opacity-40'

const pictureProps = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  className: 'h-9 w-9',
  'aria-hidden': true,
} as const

const SharePicture = (
  <svg {...pictureProps}>
    <path d="M12 14.5V3M8.5 6.2 12 3l3.5 3.2M8 9.5H5.5V21h13V9.5H16" />
  </svg>
)
const AddPicture = (
  <svg {...pictureProps}>
    <rect x="4" y="4" width="16" height="16" rx="3.5" />
    <path d="M12 8.5v7M8.5 12h7" />
  </svg>
)
const MenuPicture = (
  <svg {...pictureProps} fill="currentColor" stroke="none">
    <circle cx="12" cy="5" r="2" />
    <circle cx="12" cy="12" r="2" />
    <circle cx="12" cy="19" r="2" />
  </svg>
)
export const AppPicture = <img src={`${import.meta.env.BASE_URL}icon-192.png`} alt="" className="h-14 w-14 rounded-xl" />

function PictureStep({ number, picture, children }: { number: number; picture: ReactNode; children: ReactNode }) {
  return (
    <li className="flex items-center gap-4 rounded-xl border border-line bg-panel p-4 text-left">
      <span className="font-display text-3xl font-semibold text-accent-soft-ink">{number}</span>
      <span className="flex h-14 w-14 flex-shrink-0 items-center justify-center rounded-xl bg-white text-[#0a7aff]">
        {picture}
      </span>
      <span className="text-lg font-bold leading-tight">{children}</span>
    </li>
  )
}

// The one-tap Install button where the browser allows it, otherwise picture steps.
// `lastStep` is what to do once it's on the home screen.
export function InstallSteps({ lastStep, onInstalled }: { lastStep: ReactNode; onInstalled: () => void }) {
  const canPrompt = useSyncExternalStore(subscribeInstallPrompt, canPromptInstall)

  if (canPrompt) {
    return (
      <button
        type="button"
        onClick={() => promptInstall().then((accepted) => accepted && onInstalled(), () => {})}
        className={BIG_BUTTON}
      >
        INSTALL
      </button>
    )
  }

  return (
    <ol className="flex flex-col gap-3">
      {isIos() ? (
        <>
          <PictureStep number={1} picture={SharePicture}>
            Tap the Share button
            <span className="mt-1 block text-sm font-normal text-ink-muted">
              The square with an arrow. Don&rsquo;t see it? Tap ••• first.
            </span>
          </PictureStep>
          <PictureStep number={2} picture={AddPicture}>
            Tap Add to Home Screen
            <span className="mt-1 block text-sm font-normal text-ink-muted">
              You may have to scroll down. Then tap Add.
            </span>
          </PictureStep>
        </>
      ) : (
        <>
          <PictureStep number={1} picture={MenuPicture}>
            Tap the 3 dots
            <span className="mt-1 block text-sm font-normal text-ink-muted">
              Top right corner. On a Samsung browser, it&rsquo;s 3 lines at the bottom.
            </span>
          </PictureStep>
          <PictureStep number={2} picture={AddPicture}>
            Tap Add to Home screen
            <span className="mt-1 block text-sm font-normal text-ink-muted">
              It may say Install app instead. Then tap Install or Add.
            </span>
          </PictureStep>
        </>
      )}
      <PictureStep number={3} picture={AppPicture}>
        {lastStep}
      </PictureStep>
    </ol>
  )
}

// Full-screen instructions, opened from the profile card's Install button.
export function InstallSheet({ onClose }: { onClose: () => void }) {
  const [installed, setInstalled] = useState(false)
  return createPortal(
    <div className="fixed inset-0 z-50 flex flex-col items-center overflow-y-auto bg-surface px-6 pb-10 pt-[max(2.5rem,env(safe-area-inset-top))]">
      <div className="my-auto w-full max-w-sm py-8 text-center">
        {installed ? (
          <>
            <h2 className="mb-6 font-display text-4xl font-semibold">Done!</h2>
            <div className="mx-auto mb-6 w-fit">{AppPicture}</div>
            <p className="text-xl font-bold">Open ATLAS from your home screen.</p>
          </>
        ) : (
          <>
            <h2 className="mb-6 font-display text-3xl font-semibold">Get the ATLAS app</h2>
            <InstallSteps
              lastStep={
                <>
                  Open ATLAS from your home screen
                  <span className="mt-1 block text-sm font-normal text-ink-muted">Sign in if it asks.</span>
                </>
              }
              onInstalled={() => setInstalled(true)}
            />
          </>
        )}
        <button
          type="button"
          onClick={onClose}
          className="mt-5 w-full py-2 text-sm font-semibold text-ink-muted underline underline-offset-2"
        >
          {installed ? 'Close' : 'Not now'}
        </button>
      </div>
    </div>,
    document.body,
  )
}

const DISMISSED_KEY = 'atlas.installCardDismissedAt'
// "Not now" means not now: the card comes back after this long.
const SNOOZE_MS = 7 * 24 * 60 * 60 * 1000

function readDismissed() {
  try {
    const at = Number(localStorage.getItem(DISMISSED_KEY))
    return at > 0 && Date.now() - at < SNOOZE_MS
  } catch {
    return false
  }
}

// Dashboard card for people using ATLAS in a phone's browser. "Not now" hides it for a
// week; Install is always on the profile card too.
export function InstallCard() {
  const [dismissed, setDismissed] = useState(readDismissed)
  const [open, setOpen] = useState(false)
  const canPrompt = useSyncExternalStore(subscribeInstallPrompt, canPromptInstall)
  if (dismissed || !canInstall()) return null

  function dismiss() {
    try {
      localStorage.setItem(DISMISSED_KEY, String(Date.now()))
    } catch {
      // Not remembered, but still hidden for now.
    }
    setDismissed(true)
  }

  // Where the browser allows it, go straight to its Install prompt: one tap, no steps.
  function install() {
    if (canPrompt) promptInstall().catch(() => setOpen(true))
    else setOpen(true)
  }

  return (
    <div className="mb-6 rounded-xl border border-accent/40 bg-panel p-4">
      <div className="flex items-center gap-3.5">
        <img src={`${import.meta.env.BASE_URL}icon-192.png`} alt="" className="h-12 w-12 flex-shrink-0 rounded-xl" />
        <div className="min-w-0 flex-1">
          <div className="text-base font-bold">Get the ATLAS app</div>
          <div className="mt-0.5 text-sm text-ink-muted">Free. Takes 10 seconds. Opens like any other app.</div>
        </div>
      </div>
      <button
        type="button"
        onClick={install}
        className="mt-3.5 w-full rounded-xl bg-accent py-3.5 text-base font-bold tracking-wide text-accent-ink"
      >
        INSTALL
      </button>
      <button
        type="button"
        onClick={dismiss}
        className="mt-1 w-full py-2 text-sm font-semibold text-ink-muted"
      >
        Not now
      </button>
      {open && <InstallSheet onClose={() => setOpen(false)} />}
    </div>
  )
}
