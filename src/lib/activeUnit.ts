import { supabase } from './supabaseClient'

export interface MyUnit {
  id: string
  name: string
  is_admin: boolean
}

const STORAGE_KEY = 'atlas.activeUnit'

// Held here rather than passed down so every data helper can scope to the unit without
// each page threading it through. Set by useAuth before any page renders.
let activeUnit: MyUnit | null = null

export function setActiveUnit(unit: MyUnit | null) {
  activeUnit = unit
}

export function getActiveUnit() {
  return activeUnit
}

export function activeUnitId() {
  if (!activeUnit) throw new Error('No unit selected. Reload ATLAS and try again.')
  return activeUnit.id
}

export function activeUnitName() {
  if (!activeUnit) throw new Error('No unit selected. Reload ATLAS and try again.')
  return activeUnit.name
}

export async function listMyUnits() {
  const { data, error } = await supabase.rpc('my_units')
  if (error) throw error
  return data as MyUnit[]
}

// The unit last worked in, if still one of theirs; otherwise the first.
export function pickActiveUnit(units: MyUnit[]) {
  const saved = localStorage.getItem(STORAGE_KEY)
  return units.find((u) => u.id === saved) ?? units[0] ?? null
}

const NOTICE_KEY = 'atlas.unitChangeNotice'

// Reads and clears the message left by reloadForUnitChange.
export function takeUnitChangeNotice() {
  const message = sessionStorage.getItem(NOTICE_KEY)
  sessionStorage.removeItem(NOTICE_KEY)
  return message
}

// The open app is showing a unit the person is no longer in, or with the wrong access.
// Reload it in the right one and say why.
export function reloadForUnitChange(current: MyUnit, latest: MyUnit[]) {
  const same = latest.find((u) => u.id === current.id)
  let message: string | null = null
  if (same) {
    message = same.is_admin ? `You're now an admin in ${same.name}.` : `You're no longer an admin in ${same.name}.`
  } else if (latest.length > 0) {
    message = `You've moved to ${latest[0].name}. Your records moved with you.`
    localStorage.setItem(STORAGE_KEY, latest[0].id)
  }
  if (message) sessionStorage.setItem(NOTICE_KEY, message)
  window.location.assign(import.meta.env.BASE_URL)
}

// Whether this person was ever on a unit's roster and has since left every one.
export async function hasLeftAUnit() {
  const { data, error } = await supabase.from('unit_soldiers').select('id').not('left_at', 'is', null).limit(1)
  if (error) throw error
  return data.length > 0
}

// A full reload, so no page keeps showing the previous unit's data.
export function switchActiveUnit(unitId: string) {
  localStorage.setItem(STORAGE_KEY, unitId)
  window.location.assign(import.meta.env.BASE_URL)
}
