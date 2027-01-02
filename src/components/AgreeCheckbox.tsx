import { useState } from 'react'
import { LegalModal } from './LegalModal'
import type { LegalDoc } from '../lib/legal'

// Unchecked until they tick it. Both documents open right here to read.
export function AgreeCheckbox({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  const [reading, setReading] = useState<LegalDoc | null>(null)
  const link = (doc: LegalDoc, label: string) => (
    <button
      type="button"
      onClick={(e) => {
        e.preventDefault()
        setReading(doc)
      }}
      className="font-semibold text-accent-soft-ink underline underline-offset-2"
    >
      {label}
    </button>
  )
  return (
    <>
      <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-line bg-panel p-4 text-left">
        <input
          type="checkbox"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          className="mt-0.5 h-6 w-6 flex-shrink-0 accent-[var(--color-accent)]"
        />
        <span className="text-base leading-snug text-ink">
          I agree to the {link('terms', 'Terms of Use')} and the {link('privacy', 'Privacy Policy')}.
        </span>
      </label>
      {reading && <LegalModal doc={reading} onClose={() => setReading(null)} />}
    </>
  )
}
