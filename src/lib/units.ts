import { supabase } from './supabaseClient'

// Super-admin tools. A super-admin manages units but sees inside one only as its admin.

export interface UnitOverview {
  id: string
  name: string
  roster_count: number
  admin_count: number
  i_am_admin: boolean
}

export async function isSuperAdmin(profileId: string) {
  const { data, error } = await supabase.from('super_admins').select('profile_id').eq('profile_id', profileId).maybeSingle()
  if (error) throw error
  return !!data
}

export async function listUnitsOverview() {
  const { data, error } = await supabase.rpc('units_overview')
  if (error) throw error
  return data as UnitOverview[]
}

export async function createUnit(name: string, createdBy: string) {
  const { error } = await supabase.from('units').insert({ name: name.trim(), created_by: createdBy })
  if (error) throw error
}

export async function renameUnit(id: string, name: string) {
  const { data, error } = await supabase.from('units').update({ name: name.trim() }).eq('id', id).select('id')
  if (error) throw error
  if (data.length === 0) throw new Error('Unit was not renamed. You may not have permission.')
}

// Gives the super-admin admin access to the unit, which its other admins can see.
export async function joinUnitAsAdmin(unitId: string, profileId: string) {
  const { error } = await supabase.from('unit_admins').insert({ unit_id: unitId, profile_id: profileId, granted_by: profileId })
  if (error) throw error
}

export async function leaveUnitAsAdmin(unitId: string, profileId: string) {
  const { error } = await supabase.from('unit_admins').delete().eq('unit_id', unitId).eq('profile_id', profileId)
  if (error) throw error
}
