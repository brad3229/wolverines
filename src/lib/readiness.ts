import { aftFlag } from './aft'
import type { AftTest, Soldier } from '../types/database'

type Tone = 'good' | 'warn' | 'bad'

function aftTone(latestTest: AftTest | null): Tone {
  if (!latestTest) return 'good'
  // A failed test is a no-go regardless of how recently it was taken --
  // the date-based flag below only ever answers "is a retest due soon,"
  // which used to be the only thing checked here even for a soldier who
  // just failed a brand-new test.
  if (latestTest.overall_result === 'nogo') return 'bad'
  const { flag } = aftFlag(latestTest.test_date)
  if (flag === 'expired') return 'bad'
  if (flag === 'soon') return 'warn'
  return 'good'
}

export interface ReadinessSummary {
  total: number
  goCount: number
  atRiskCount: number
  noGoCount: number
  pct: number
}

// Same AFT-only deployability rule the Readiness Matrix uses (CAC/GTCC/NCOER
// are tracked there too, but don't affect whether a soldier counts as deployable) --
// kept here as the one shared source of truth so this summary and the matrix's
// DEPLOYABLE % can never quietly drift apart.
export function computeReadinessSummary(soldiers: Soldier[], aftTests: AftTest[]): ReadinessSummary {
  const latestAftBySoldier = new Map<string, AftTest>()
  for (const test of aftTests) {
    if (!latestAftBySoldier.has(test.soldier_id)) latestAftBySoldier.set(test.soldier_id, test)
  }

  let goCount = 0
  let atRiskCount = 0
  let noGoCount = 0
  for (const s of soldiers) {
    if (s.status !== 'active') continue
    // MRC used to count here too; it was taken out of ATLAS to keep medical info out.
    const tone = aftTone(latestAftBySoldier.get(s.id) ?? null)
    if (tone === 'good') goCount++
    else if (tone === 'warn') atRiskCount++
    else noGoCount++
  }

  const total = goCount + atRiskCount + noGoCount
  return { total, goCount, atRiskCount, noGoCount, pct: total > 0 ? Math.round((goCount / total) * 100) : 0 }
}
