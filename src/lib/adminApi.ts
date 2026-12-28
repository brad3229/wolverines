import { supabase } from './supabaseClient'
import { functionErrorMessage } from './errors'
import { activeUnitId } from './activeUnit'
import type { UserRole } from '../types/database'

// Creates (or replaces) a Soldier's pending account and returns the one-time
// token for its invite link. No email is sent.
export async function createSoldierInvite(params: { email: string; soldierId: string }) {
  const { data, error } = await supabase.functions.invoke('invite-soldier', {
    body: { action: 'create', email: params.email, soldierId: params.soldierId },
  })
  if (error) throw new Error(await functionErrorMessage(error, 'Failed to create invite'))
  return (data as { token: string }).token
}

// Returns a one-time token that lets a Soldier replace a forgotten password.
// Their current password keeps working until they use it.
export async function createPasswordReset(soldierId: string) {
  const { data, error } = await supabase.functions.invoke('invite-soldier', {
    body: { action: 'reset', soldierId },
  })
  if (error) throw new Error(await functionErrorMessage(error, 'Failed to create reset code'))
  return data as { token: string; email: string; lastSignInAt: string }
}

// Null until the Soldier has set up their account.
export async function getLastSignIn(soldierId: string) {
  const { data, error } = await supabase.functions.invoke('invite-soldier', {
    body: { action: 'status', soldierId },
  })
  if (error) throw new Error(await functionErrorMessage(error, 'Failed to check account'))
  return (data as { lastSignInAt: string | null }).lastSignInAt
}

// Admin of the active unit only.
export async function setUserRole(params: { profileId: string; role: UserRole }) {
  const { data, error } = await supabase.functions.invoke('set-user-role', {
    body: { profileId: params.profileId, role: params.role, unitId: activeUnitId() },
  })
  if (error) throw new Error(await functionErrorMessage(error, 'Failed to update role'))
  return data as { profileId: string; role: UserRole }
}

// Clears every MFA factor off another admin's account -- for when they've
// lost their authenticator and can't get past the mandatory MFA gate
// themselves. Only usable by an admin who *can* currently sign in.
export async function resetUserMfa(profileId: string) {
  const { data, error } = await supabase.functions.invoke('reset-mfa', {
    body: { profileId },
  })
  if (error) throw new Error(await functionErrorMessage(error, 'Failed to reset MFA'))
  return data as { profileId: string; factorsRemoved: number }
}
