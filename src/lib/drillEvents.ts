import { supabase } from './supabaseClient'
import { formatDate, todayLocalDateString } from './dates'
import { activeUnitId } from './activeUnit'
import type { DrillEvent, DrillEventType } from '../types/database'

export const EVENT_TYPE_LABEL: Record<DrillEventType, string> = {
  drill: 'Drill',
  annual_training: 'Annual Training',
}

export function formatEventDateRange(event: DrillEvent) {
  return event.end_date === event.event_date
    ? formatDate(event.event_date)
    : `${formatDate(event.event_date)} – ${formatDate(event.end_date)}`
}

export async function listDrillEvents() {
  const { data, error } = await supabase
    .from('drill_events')
    .select('*')
    .eq('unit_id', activeUnitId())
    .order('event_date', { ascending: true })
  if (error) throw error
  return data as DrillEvent[]
}

export async function getDrillEvent(id: string) {
  const { data, error } = await supabase.from('drill_events').select('*').eq('id', id).single()
  if (error) throw error
  return data as DrillEvent
}

export async function createDrillEvent(event: Partial<DrillEvent>) {
  const { data, error } = await supabase.from('drill_events').insert({ ...event, unit_id: activeUnitId() }).select().single()
  if (error) throw error
  return data as DrillEvent
}

export async function updateDrillEvent(id: string, updates: Partial<DrillEvent>) {
  const { data, error } = await supabase
    .from('drill_events')
    .update(updates)
    .eq('id', id)
    .select()
    .single()
  if (error) throw error
  return data as DrillEvent
}

// Keeps the event and its records, unlike deleting it.
export async function setDrillEventCancelled(id: string, cancelled: boolean) {
  return updateDrillEvent(id, { cancelled_at: cancelled ? new Date().toISOString() : null })
}

// Also deletes the event's attendance and SUTA requests (database cascade).
export async function deleteDrillEvent(id: string) {
  const { data, error } = await supabase.from('drill_events').delete().eq('id', id).select('id')
  if (error) throw error
  // Row-level security makes a disallowed delete match nothing instead of failing.
  if (data.length === 0) throw new Error('Event was not deleted. It may already be gone, or you may not have permission.')
}

// "07:00:00" or "07:00" -> "0700", the way the unit writes report times.
export function militaryTime(time: string | null) {
  return time ? time.slice(0, 5).replace(':', '') : null
}

export function isEventOpenForCheckIn(event: DrillEvent) {
  const today = todayLocalDateString()
  return !event.cancelled_at && event.event_date <= today && today <= event.end_date
}

// location is free text (an armory name, an address, whatever the admin typed),
// so a Maps *search* URL is what actually resolves it, rather than a directions
// or place-id link that would require a precise, structured address.
export function googleMapsUrl(location: string) {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(location)}`
}

// For "Copy from last drill": the latest drill (by date, not this one) with any details.
export function lastDrillWithDetails(events: DrillEvent[], excludeId?: string) {
  return (
    [...events]
      .filter((e) => e.id !== excludeId && (e.uniform || e.bring_items || e.schedule))
      .sort((a, b) => b.event_date.localeCompare(a.event_date))[0] ?? null
  )
}
