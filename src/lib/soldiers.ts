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
export type CreateSoldierResult = { status: 'added'; soldier: Soldier } | { status: 'requested' }

// Checks the DoD ID first so nobody already in ATLAS (say, from another state) gets a
// second record. If they're already in ATLAS, nothing is created and the ATLAS admin is
// asked to add their existing record to this unit instead.
export async function createSoldier(soldier: Partial<Soldier>): Promise<CreateSoldierResult> {
  const unitId = activeUnitId()
  const { data: check, error: checkError } = await supabase.rpc('check_new_soldier', {
    p_unit_id: unitId,
    p_dod_id: soldier.dod_id ?? '',
    p_rank: soldier.rank ?? '',
    p_first_name: soldier.first_name ?? '',
    p_last_name: soldier.last_name ?? '',
  })
  if (checkError) throw checkError
  if (check === 'on_roster') throw new Error('Someone with that DoD ID is already on your roster.')
  if (check === 'requested') return { status: 'requested' }

  const { data, error } = await supabase.from('soldiers').insert(soldier).select().single()
  if (error) throw error
  const { error: placeError } = await supabase.rpc('place_new_soldier', { p_soldier_id: data.id, p_unit_id: unitId })
  if (placeError) {
    await supabase.from('soldiers').delete().eq('id', data.id)
    throw placeError
  }
  return { status: 'added', soldier: data as Soldier }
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
