export const SSN_MESSAGE = 'Don’t put Social Security numbers in ATLAS. Take it out and try again.'

// 123-45-6789, or the same split up with spaces or dots.
const FORMATTED = /(^|\D)\d{3}([- .–])\d{2}\2\d{4}(?!\d)/
// Nine digits on their own: phone numbers and DOD IDs have ten. Digits touching
// letters don't count, since record IDs can contain such runs by chance.
const NINE_DIGITS = /(^|\W)\d{9}(?!\w)/
const LABELLED = /ssn\d{9}(?!\d)/i

// Checks everything about to be saved. Old values in edit requests are skipped,
// or nobody could correct a number that's already in there.
export function containsSsn(value: unknown, field?: string): boolean {
  if (typeof value === 'string') {
    // A full zip code is also nine digits.
    return FORMATTED.test(value) || (field !== 'zip_code' && (NINE_DIGITS.test(value) || LABELLED.test(value)))
  }
  if (typeof value !== 'object' || value === null) return false
  if (Array.isArray(value)) return value.some((item) => containsSsn(item))
  const row = value as Record<string, unknown>
  return Object.entries(row).some(
    ([key, v]) =>
      key !== 'old_value' && containsSsn(v, key === 'new_value' && typeof row.field_name === 'string' ? row.field_name : key),
  )
}
