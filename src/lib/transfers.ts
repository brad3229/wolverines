import { supabase } from './supabaseClient'
import { activeUnitId } from './activeUnit'

// For the signed-in Soldier: a one-time code (XXXX-XXXX-XXXX, good for 7 days) to give
// their new unit's admin. Making a new one cancels the old.
export async function createTransferCode() {
  const { data, error } = await supabase.rpc('create_transfer_code')
  if (error) throw error
  return data as string
}

// For an admin of the active unit: moves the Soldier who made the code into it, off
// their old roster. Returns their soldier id.
export async function redeemTransferCode(code: string) {
  const { data, error } = await supabase.rpc('redeem_transfer_code', { p_code: code, p_unit_id: activeUnitId() })
  if (error) throw error
  return data as string
}

// Off the active unit's roster. The unit keeps its records about them.
export async function removeFromUnit(soldierId: string) {
  const { error } = await supabase.rpc('remove_from_unit', { p_soldier_id: soldierId, p_unit_id: activeUnitId() })
  if (error) throw error
}

export interface FormerSoldier {
  id: string
  rank: string
  first_name: string
  last_name: string
}

// People who have left the active unit: name and rank only, to label its older records.
export async function listFormerSoldiers() {
  const { data, error } = await supabase.rpc('former_unit_soldiers', { p_unit_id: activeUnitId() })
  if (error) throw error
  return data as FormerSoldier[]
}

export function formerSoldierLabel(s: FormerSoldier) {
  return `${s.rank} ${s.last_name}, ${s.first_name} (left unit)`
}
