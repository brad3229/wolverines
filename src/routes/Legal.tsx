import { Link, useNavigate } from 'react-router-dom'
import { LegalBody } from '../components/LegalModal'
import { LEGAL_TITLE, type LegalDoc } from '../lib/legal'

// /privacy, /terms and /credits: readable by anyone, signed in or not.
export function LegalPage({ doc }: { doc: LegalDoc }) {
  const navigate = useNavigate()
  return (
    <div className="min-h-dvh bg-surface px-5 pb-12 pt-[max(1.5rem,env(safe-area-inset-top))]">
      <div className="mx-auto max-w-[640px]">
        <div className="mb-5 flex items-center justify-between">
          <img src={`${import.meta.env.BASE_URL}atlas-wordmark-dark.png`} alt="ATLAS" className="h-6 w-auto" />
          <button
            onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/login'))}
            className="rounded-md bg-neutral-bg px-4 py-2 text-xs font-bold tracking-wide text-neutral-ink"
          >
            BACK
          </button>
        </div>
        <h1 className="mb-1 font-display text-3xl font-semibold uppercase">{LEGAL_TITLE[doc]}</h1>
        <LegalBody doc={doc} />
        <LegalLinks className="mt-8" />
      </div>
    </div>
  )
}

export function LegalLinks({ className = '' }: { className?: string }) {
  return (
    <nav className={`flex justify-center gap-4 text-xs text-ink-muted ${className}`}>
      <Link to="/privacy" className="underline underline-offset-2">
        Privacy
      </Link>
      <Link to="/terms" className="underline underline-offset-2">
        Terms
      </Link>
      <Link to="/credits" className="underline underline-offset-2">
        Credits
      </Link>
    </nav>
  )
}
