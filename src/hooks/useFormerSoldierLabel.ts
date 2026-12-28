import { useEffect, useState } from 'react'
import { formerSoldierLabel, listFormerSoldiers } from '../lib/transfers'

// Labels for people who have left the active unit, for its older records about them.
// Returns null for anyone else, so pages fall back to their own label.
export function useFormerSoldierLabel() {
  const [labels, setLabels] = useState<Map<string, string>>(new Map())

  useEffect(() => {
    let active = true
    listFormerSoldiers()
      .then((former) => active && setLabels(new Map(former.map((s) => [s.id, formerSoldierLabel(s)]))))
      .catch(() => {})
    return () => {
      active = false
    }
  }, [])

  return (soldierId: string) => labels.get(soldierId) ?? null
}
