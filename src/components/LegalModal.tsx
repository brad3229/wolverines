import { createPortal } from 'react-dom'
import { Credits, PrivacyPolicy, TermsOfUse } from './LegalDocs'
import { LEGAL_TITLE, type LegalDoc } from '../lib/legal'

export function LegalBody({ doc }: { doc: LegalDoc }) {
  if (doc === 'privacy') return <PrivacyPolicy />
  if (doc === 'terms') return <TermsOfUse />
  return <Credits />
}

// A document opened over whatever screen is showing (account setup, the agree screen),
// where there's no page to go to.
export function LegalModal({ doc, onClose }: { doc: LegalDoc; onClose: () => void }) {
  return createPortal(
    <div className="fixed inset-0 z-[60] flex flex-col bg-surface" role="dialog" aria-modal="true" aria-label={LEGAL_TITLE[doc]}>
      <div className="flex flex-shrink-0 items-center justify-between border-b border-line px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <h1 className="font-display text-xl font-semibold uppercase">{LEGAL_TITLE[doc]}</h1>
        <button onClick={onClose} className="rounded-md bg-neutral-bg px-4 py-2 text-xs font-bold tracking-wide text-neutral-ink">
          CLOSE
        </button>
      </div>
      <div className="flex-1 overflow-y-auto px-5 pb-10 pt-4">
        <div className="mx-auto max-w-[640px]">
          <LegalBody doc={doc} />
        </div>
      </div>
    </div>,
    document.body,
  )
}
