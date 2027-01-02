import { useEffect, useState } from 'react'
import { useAuth } from '../hooks/useAuth'
import { getUnitInfo, updateUnitInfo, type UnitInfo } from '../lib/units'
import { errorMessage } from '../lib/errors'

const inputClass =
  'w-full rounded-md border border-line bg-surface px-3 py-2.5 text-sm text-ink focus:border-accent focus:outline-none'
const labelClass = 'mb-1 block text-xs font-semibold tracking-wide text-ink-dim'

const EMPTY: UnitInfo = { uic: '', street_address: '', city: '', state: '', zip_code: '' }

// Checked here first so a typo gets a plain message, not a database error.
function problem(info: UnitInfo): string | null {
  const uic = (info.uic ?? '').replace(/\s/g, '')
  if (uic && !/^[A-Za-z0-9]{6}$/.test(uic)) return 'A UIC is 6 letters and numbers, like W1AB2C.'
  const state = (info.state ?? '').trim()
  if (state && !/^[A-Za-z]{2}$/.test(state)) return 'Use the 2-letter state, like NC.'
  const zip = (info.zip_code ?? '').trim()
  if (zip && !/^[0-9]{5}(-[0-9]{4})?$/.test(zip)) return 'A ZIP code is 5 digits, like 28405.'
  return null
}

// Admin-only section of Settings: the unit's UIC and address, shown to everyone in the
// unit on their profile card.
export function UnitInfoEditor() {
  const { unit, role } = useAuth()
  const [info, setInfo] = useState<UnitInfo | null>(null)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!unit || role !== 'admin') return
    getUnitInfo(unit.id)
      .then((i) => setInfo({ ...EMPTY, ...Object.fromEntries(Object.entries(i).map(([k, v]) => [k, v ?? ''])) }))
      .catch((err) => setError(errorMessage(err, 'Failed to load unit info')))
  }, [unit, role])

  if (!unit || role !== 'admin') return null

  function set(key: keyof UnitInfo, value: string) {
    setInfo((prev) => (prev ? { ...prev, [key]: value } : prev))
    setSaved(false)
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault()
    if (!info || !unit) return
    const issue = problem(info)
    if (issue) {
      setError(issue)
      return
    }
    setSaving(true)
    setError(null)
    try {
      await updateUnitInfo(unit.id, info)
      setSaved(true)
    } catch (err) {
      setError(errorMessage(err, 'Failed to save unit info'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <h2 className="mb-2.5 font-display text-sm font-semibold tracking-wide text-ink-dim">UNIT INFO</h2>
      <form onSubmit={handleSave} className="mb-6 flex flex-col gap-3 rounded-xl border border-line bg-panel p-4">
        <p className="text-xs text-ink-muted">
          Everyone in {unit.name} sees this on their profile card, for filling out forms.
        </p>
        {info === null ? (
          <p className="text-sm text-ink-muted">{error ?? 'Loading…'}</p>
        ) : (
          <>
            <div>
              <label className={labelClass}>UIC</label>
              <input
                value={info.uic ?? ''}
                onChange={(e) => set('uic', e.target.value.toUpperCase())}
                placeholder="6 characters"
                maxLength={8}
                autoCapitalize="characters"
                autoComplete="off"
                className={`${inputClass} max-w-[180px] font-mono tracking-widest`}
              />
            </div>
            <div>
              <label className={labelClass}>STREET ADDRESS</label>
              <input value={info.street_address ?? ''} onChange={(e) => set('street_address', e.target.value)} className={inputClass} />
            </div>
            <div className="grid grid-cols-[1fr_70px_100px] gap-2">
              <div>
                <label className={labelClass}>CITY</label>
                <input value={info.city ?? ''} onChange={(e) => set('city', e.target.value)} className={inputClass} />
              </div>
              <div>
                <label className={labelClass}>STATE</label>
                <input
                  value={info.state ?? ''}
                  onChange={(e) => set('state', e.target.value.toUpperCase())}
                  maxLength={2}
                  placeholder="NC"
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>ZIP</label>
                <input
                  value={info.zip_code ?? ''}
                  onChange={(e) => set('zip_code', e.target.value)}
                  inputMode="numeric"
                  maxLength={10}
                  className={inputClass}
                />
              </div>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="submit"
                disabled={saving}
                className="rounded-md bg-accent px-4 py-2 text-xs font-bold tracking-wide text-accent-ink disabled:opacity-50"
              >
                {saving ? 'SAVING...' : 'SAVE'}
              </button>
              {saved && <span className="text-sm text-good-ink">Saved</span>}
            </div>
            {error && <p className="text-sm text-bad-ink">{error}</p>}
          </>
        )}
      </form>
    </>
  )
}
