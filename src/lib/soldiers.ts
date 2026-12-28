import { supabase } from './supabaseClient'
import { activeUnitId } from './activeUnit'
import { omit } from './omit'
import type { Soldier, Platoonmate } from '../types/database'

// The active unit's current roster. An admin of several units can see all their
// soldiers, so this filters to the one being worked in.
export async function listSoldiers() {
  const { data, error } = await supabase
    .from('soldiers')
    .select('*, unit_soldiers!inner(unit_id)')
    .eq('unit_soldiers.unit_id', activeUnitId())
    .is('unit_soldiers.left_at', null)
    .order('last_name', { ascending: true })
  if (error) throw error
  return data.map((row) => omit(row, 'unit_soldiers')) as Soldier[]
}

export async function getSoldier(id: string) {
  const { data, error } = await supabase.from('soldiers').select('*').eq('id', id).single()
  if (error) throw error
  return data as Soldier
}

export async function getOwnSoldierRecord(profileId: string) {
  const { data, error } = await supabase
    .from('soldiers')
    .select('*')
    .eq('profile_id', profileId)
    .single()
  if (error) throw error
  return data as Soldier
}

// Phone directory for the caller's own platoon -- name/rank/phone/avatar
// only, via a security-definer function, not the full Soldier record.
export async function listPlatoonmates() {
  const { data, error } = await supabase.rpc('platoonmates_directory')
  if (error) throw error
  return data as Platoonmate[]
}

// Adds the soldier, then puts them on the active unit's roster. If that second step
// fails, the new soldier is deleted rather than left on no roster.
export async function createSoldier(soldier: Partial<Soldier>) {
  const unitId = activeUnitId()
  const { data, error } = await supabase.from('soldiers').insert(soldier).select().single()
  if (error) throw error
  const { error: placeError } = await supabase.rpc('place_new_soldier', { p_soldier_id: data.id, p_unit_id: unitId })
  if (placeError) {
    await supabase.from('soldiers').delete().eq('id', data.id)
    throw placeError
  }
  return data as Soldier
}

export async function updateSoldier(id: string, updates: Partial<Soldier>) {
  const { data, error } = await supabase
    .from('soldiers')
    .update(updates)
    .eq('id', id)
    .select()
    .single()
  if (error) throw error
  return data as Soldier
}
