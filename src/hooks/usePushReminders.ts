import { useEffect, useState } from 'react'
import { getPushStatus, subscribeToPush, unsubscribeFromPush } from '../lib/pushNotifications'
import type { PushStatus } from '../lib/pushNotifications'
import { errorMessage } from '../lib/errors'

export function usePushReminders() {
  const [status, setStatus] = useState<PushStatus | 'loading'>('loading')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    getPushStatus()
      .then((s) => active && setStatus(s))
      .catch(() => active && setStatus('unsubscribed'))
    return () => {
      active = false
    }
  }, [])

  async function toggle() {
    setError(null)
    setBusy(true)
    try {
      if (status === 'subscribed') {
        await unsubscribeFromPush()
        setStatus('unsubscribed')
      } else {
        const permission = await Notification.requestPermission()
        if (permission === 'denied') setStatus('denied')
        // 'default' means the prompt was closed without an answer.
        if (permission !== 'granted') return
        await subscribeToPush()
        setStatus('subscribed')
      }
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return { status, busy, error, toggle }
}
