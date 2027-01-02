import { supabase } from './supabaseClient'

// Bump LEGAL_VERSION whenever the Privacy Policy or Terms change in a way people should
// agree to again: everyone whose accepted version differs is asked on their next visit.
export const LEGAL_VERSION = '2027-01-02'
export const LEGAL_EFFECTIVE = 'January 2, 2027'

export type LegalDoc = 'privacy' | 'terms' | 'credits'

export const LEGAL_TITLE: Record<LegalDoc, string> = {
  privacy: 'Privacy Policy',
  terms: 'Terms of Use',
  credits: 'Credits',
}

// Where privacy questions and data requests go. Set at build time from the
// VITE_LEGAL_CONTACT_EMAIL secret (see deploy.yml), so the address lives on the
// published pages but never in this public repository. Null when unset: the documents
// then point people to their unit admin instead.
export const LEGAL_CONTACT_EMAIL: string | null = import.meta.env.VITE_LEGAL_CONTACT_EMAIL?.trim() || null

export async function acceptTerms() {
  const { error } = await supabase.rpc('accept_terms', { p_version: LEGAL_VERSION })
  if (error) throw error
}

// The version this person last agreed to, or null if never.
export async function getAcceptedTermsVersion(profileId: string) {
  const { data, error } = await supabase.from('profiles').select('terms_version').eq('id', profileId).single()
  if (error) throw error
  return (data as { terms_version: string | null }).terms_version
}
