import { supabase } from './supabaseClient'
import { activeUnitId } from './activeUnit'

// Transfers are admin to admin: the losing unit sends a Soldier, the gaining unit
// accepts or declines. The Soldier doesn't have to do anything.

export interface UnitName {
  id: string
  name: string
}

// Every unit but the active one, for picking where a Soldier is going.
export async function listOtherUnits() {
  const { data, error } = await supabase.rpc('units_directory')
  if (error) throw error
  const unitId = activeUnitId()
  return (data as UnitName[]).filter((u) => u.id !== unitId)
}

export async function requestTransfer(soldierId: string, toUnitId: string) {
  const { error } = await supabase.rpc('request_transfer', {
    p_soldier_id: soldierId,
    p_from_unit_id: activeUnitId(),
    p_to_unit_id: toUnitId,
  })
  if (error) throw error
}

export async function cancelTransfer(transferId: string) {
  const { error } = await supabase.rpc('cancel_transfer', { p_transfer_id: transferId })
  if (error) throw error
}

export interface IncomingTransfer {
  id: string
  soldier_rank: string
  soldier_first_name: string
  soldier_last_name: string
  from_unit_name: string
  requested_at: string
}

// Waiting on the active unit to accept. Only rank, name and the sending unit.
export async function listIncomingTransfers() {
  const { data, error } = await supabase.rpc('incoming_transfers', { p_unit_id: activeUnitId() })
  if (error) throw error
  return data as IncomingTransfer[]
}

export interface OutgoingTransfer {
  id: string
  soldier_id: string
  to_unit_name: string
  requested_at: string
}

// Sent by the active unit and still waiting.
export async function listOutgoingTransfers() {
  const { data, error } = await supabase.rpc('outgoing_transfers', { p_unit_id: activeUnitId() })
  if (error) throw error
  return data as OutgoingTransfer[]
}

export async function acceptTransfer(transferId: string) {
  const { error } = await supabase.rpc('accept_transfer', { p_transfer_id: transferId })
  if (error) throw error
}

export async function declineTransfer(transferId: string) {
  const { error } = await supabase.rpc('decline_transfer', { p_transfer_id: transferId })
  if (error) throw error
}

// Off the active unit's roster (ETS, discharge). The unit keeps its records about them.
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
