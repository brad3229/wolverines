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

// A full reload, so no page keeps showing the previous unit's data.
export function switchActiveUnit(unitId: string) {
  localStorage.setItem(STORAGE_KEY, unitId)
  window.location.assign(import.meta.env.BASE_URL)
}
