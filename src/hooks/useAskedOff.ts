import { useEffect, useState } from 'react'
import { listSutaRequestsForEvent } from '../lib/sutaRequests'
import type { SutaRequest } from '../types/database'

// Each Soldier's SUTA request for this drill, if they put one in. Used by both
// attendance screens so cadre see who asked off without leaving the page.
export function useAskedOff(eventId: string | undefined) {
  const [bySoldier, setBySoldier] = useState<Record<string, SutaRequest>>({})
  useEffect(() => {
    setBySoldier({})
    if (!eventId) return
    let active = true
    listSutaRequestsForEvent(eventId)
      .then((rows) => {
        if (!active) return
        const map: Record<string, SutaRequest> = {}
        for (const r of rows) map[r.soldier_id] = r
        setBySoldier(map)
      })
      // Only the tags are lost; marking attendance still works.
      .catch(() => {})
    return () => {
      active = false
    }
  }, [eventId])
  return bySoldier
}
