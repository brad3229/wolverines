import { initialInvite } from './authFlow'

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

// Fires once, soon after page load, so this has to listen from the start. Only
// invites hold it back for their own button; elsewhere Chrome shows its usual offer.
if (initialInvite) {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    setInstallPrompt(e as InstallPromptEvent)
  })
}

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
