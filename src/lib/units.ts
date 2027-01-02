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

// Override for stuck transfers: every waiting transfer, from any unit.
export interface PendingTransfer {
  id: string
  soldier_rank: string
  soldier_first_name: string
  soldier_last_name: string
  from_unit_name: string
  to_unit_name: string
  to_unit_admin_count: number
  requested_at: string
}

export async function listAllPendingTransfers() {
  const { data, error } = await supabase.rpc('all_pending_transfers')
  if (error) throw error
  return data as PendingTransfer[]
}

export async function completeTransferAsSuperAdmin(transferId: string) {
  const { error } = await supabase.rpc('super_complete_transfer', { p_transfer_id: transferId })
  if (error) throw error
}

export async function cancelTransferAsSuperAdmin(transferId: string) {
  const { error } = await supabase.rpc('super_cancel_transfer', { p_transfer_id: transferId })
  if (error) throw error
}

// Rank, name and current units only: enough to be sure it's the right person.
export interface FoundSoldier {
  id: string
  rank: string
  first_name: string
  last_name: string
  current_units: string | null
}

export async function findSoldierByDodId(dodId: string) {
  const { data, error } = await supabase.rpc('super_find_soldier', { p_dod_id: dodId })
  if (error) throw error
  return data as FoundSoldier[]
}

// Off every roster they're on, into this unit, without either unit acting.
export async function moveSoldierAsSuperAdmin(soldierId: string, toUnitId: string) {
  const { error } = await supabase.rpc('super_move_soldier', { p_soldier_id: soldierId, p_to_unit_id: toUnitId })
  if (error) throw error
}

// A unit tried to add someone whose DoD ID is already in ATLAS (see check_new_soldier).
// Shows the name the unit typed beside the record's real one, so a typo is easy to spot.
export interface JoinRequest {
  id: string
  unit_name: string
  entered_rank: string | null
  entered_first_name: string | null
  entered_last_name: string | null
  soldier_rank: string
  soldier_first_name: string
  soldier_last_name: string
  current_units: string | null
  requested_at: string
}

export async function listJoinRequests() {
  const { data, error } = await supabase.rpc('all_join_requests')
  if (error) throw error
  return data as JoinRequest[]
}

export async function acceptJoinRequest(id: string) {
  const { error } = await supabase.rpc('accept_join_request', { p_request_id: id })
  if (error) throw error
}

export async function declineJoinRequest(id: string) {
  const { error } = await supabase.rpc('decline_join_request', { p_request_id: id })
  if (error) throw error
}

// A unit's UIC and address, for forms. Everyone in the unit can read it; its admins edit it.
export interface UnitInfo {
  uic: string | null
  street_address: string | null
  city: string | null
  state: string | null
  zip_code: string | null
}

export async function getUnitInfo(unitId: string) {
  const { data, error } = await supabase
    .from('units')
    .select('uic, street_address, city, state, zip_code')
    .eq('id', unitId)
    .single()
  if (error) throw error
  return data as UnitInfo
}

export async function updateUnitInfo(unitId: string, info: UnitInfo) {
  const { error } = await supabase.rpc('update_unit_info', {
    p_unit_id: unitId,
    p_uic: info.uic ?? '',
    p_street_address: info.street_address ?? '',
    p_city: info.city ?? '',
    p_state: info.state ?? '',
    p_zip_code: info.zip_code ?? '',
  })
  if (error) throw error
}

// One line for forms and maps, e.g. "2412 Infantry Rd, Wilmington, NC 28405".
export function unitAddressLine(info: UnitInfo) {
  const cityLine = [info.city, [info.state, info.zip_code].filter(Boolean).join(' ')].filter(Boolean).join(', ')
  return [info.street_address, cityLine].filter(Boolean).join(', ')
}
