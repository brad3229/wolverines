import { supabase } from './supabaseClient'
import { activeUnitId } from './activeUnit'
import type { UserRole } from '../types/database'

// Admin or Soldier in the active unit; being an admin elsewhere doesn't count here.
export async function getProfileRole(profileId: string) {
  const { data, error } = await supabase
    .from('unit_admins')
    .select('profile_id')
    .eq('unit_id', activeUnitId())
    .eq('profile_id', profileId)
    .maybeSingle()
  if (error) throw error
  return (data ? 'admin' : 'soldier') as UserRole
}

export interface AdminProfile {
  id: string
}

// The active unit's admins. profiles has no name/email of its own -- callers cross-reference against
// the roster (soldiers.profile_id) to show something more useful than a
// bare UUID, same as SoldierDetail already does for account role lookups.
export async function listAdminProfiles() {
  const { data, error } = await supabase.from('unit_admins').select('profile_id').eq('unit_id', activeUnitId())
  if (error) throw error
  return data.map((row) => ({ id: row.profile_id })) as AdminProfile[]
}
