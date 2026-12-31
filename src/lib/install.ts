// Chrome-only event, missing from TypeScript's DOM types.
interface InstallPromptEvent extends Event {
  prompt: () => Promise<{ outcome: 'accepted' | 'dismissed' }>
}

let installPrompt: InstallPromptEvent | null = null
const listeners = new Set<() => void>()

function setInstallPrompt(event: InstallPromptEvent | null) {
  installPrompt = event
  listeners.forEach((listener) => listener())
}

// Fires soon after page load, so this has to listen from the start. Held back from
// Chrome's own small offer so ATLAS's Install buttons (invite setup, the dashboard
// card, the profile card) can show it when the person asks.
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault()
  setInstallPrompt(e as InstallPromptEvent)
})

// Installed some other way (Chrome's menu): the saved offer is spent.
window.addEventListener('appinstalled', () => setInstallPrompt(null))

export function subscribeInstallPrompt(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export const canPromptInstall = () => installPrompt !== null

export async function promptInstall(): Promise<boolean> {
  const event = installPrompt
  if (!event) return false
  // Each event can only be used once.
  setInstallPrompt(null)
  return (await event.prompt()).outcome === 'accepted'
}

export function isIos(): boolean {
  return (
    /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
  )
}

export const isAndroid = () => /Android/.test(navigator.userAgent)

export const isInstalled = () => window.matchMedia('(display-mode: standalone)').matches

// A phone, in a browser tab rather than the installed app.
export const canInstall = () => (isIos() || isAndroid()) && !isInstalled()
