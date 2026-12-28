import { supabase } from './supabaseClient'
import { activeUnitId } from './activeUnit'
import type { GearRequest, GearRequestCategory } from '../types/database'

export const GEAR_CATEGORY_LABEL: Record<GearRequestCategory, string> = {
  initial_issue: 'Initial Issue (New Soldier)',
  missing_lost: 'Missing / Lost',
  damaged: 'Damaged / Worn Out',
  wrong_size: 'Wrong Size',
  other: 'Other',
}

export async function listGearRequests() {
  const { data, error } = await supabase
    .from('gear_requests')
    .select('*')
    .eq('unit_id', activeUnitId())
    .order('reported_at', { ascending: false })
  if (error) throw error
  return data as GearRequest[]
}

export async function listOwnGearRequests(soldierId: string) {
  const { data, error } = await supabase
    .from('gear_requests')
    .select('*')
    .eq('soldier_id', soldierId)
    .eq('unit_id', activeUnitId())
    .order('reported_at', { ascending: false })
  if (error) throw error
  return data as GearRequest[]
}

export async function submitGearRequest(params: { soldierId: string; category: GearRequestCategory; description: string }) {
  const { data, error } = await supabase
    .from('gear_requests')
    .insert({
      unit_id: activeUnitId(),
      soldier_id: params.soldierId,
      category: params.category,
      description: params.description,
      status: 'open',
    })
    .select()
    .single()
  if (error) throw error
  return data as GearRequest
}

export async function markGearRequestInProgress(params: { id: string }) {
  const { data, error } = await supabase
    .from('gear_requests')
    .update({ status: 'in_progress' })
    .eq('id', params.id)
    .select()
    .single()
  if (error) throw error
  return data as GearRequest
}

export async function resolveGearRequest(params: { id: string; resolvedBy: string; notes: string }) {
  const { data, error } = await supabase
    .from('gear_requests')
    .update({
      status: 'resolved',
      resolved_by: params.resolvedBy,
      resolved_at: new Date().toISOString(),
      resolution_notes: params.notes || null,
    })
    .eq('id', params.id)
    .select()
    .single()
  if (error) throw error
  return data as GearRequest
}

export async function sendGearRequestBackForCorrection(params: { id: string; notes: string }) {
  const { data, error } = await supabase
    .from('gear_requests')
    .update({ status: 'open', correction_notes: params.notes })
    .eq('id', params.id)
    .select()
    .single()
  if (error) throw error
  return data as GearRequest
}

// RLS only allows this while correction_notes is set, and only lets it clear
// that note -- see gear_requests_resubmit_own.
export async function resubmitGearRequest(params: { id: string; category: GearRequestCategory; description: string }) {
  const { data, error } = await supabase
    .from('gear_requests')
    .update({ category: params.category, description: params.description, status: 'open', correction_notes: null })
    .eq('id', params.id)
    .select()
    .single()
  if (error) throw error
  return data as GearRequest
}

