import { useEffect, useRef, useState } from 'react'
import type { ReactNode, TouchEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import { switchActiveUnit } from '../lib/activeUnit'
import { getUnitInfo, unitAddressLine, type UnitInfo } from '../lib/units'
import { googleMapsUrl } from '../lib/drillEvents'
import { listRecentNotifications } from '../lib/notifications'
import { signOut } from '../lib/pushNotifications'
import { formatDate } from '../lib/dates'
import { CAC_WARNING_DAYS, ETS_WARNING_DAYS, daysUntil, flagForDate } from '../lib/expirations'
import { AFT_RESULT_LABEL, AFT_WARNING_DAYS, aftDueDate, listAftTestsForSoldier } from '../lib/aft'
import {
  WEAPONS_QUAL_RATING_LABEL,
  WEAPONS_QUAL_WARNING_DAYS,
  listWeaponsQualificationsForSoldier,
  weaponsQualDueDate,
} from '../lib/weaponsQual'
import type { AftTest, Notification, WeaponsQualification } from '../types/database'
import { IconBell, IconClose, IconPencil, IconSettings, IconSignOut, IconSwap } from './icons'
import { InstallSheet } from './InstallApp'
import { canInstall, canPromptInstall, promptInstall } from '../lib/install'

interface ProfileSheetProps {
  open: boolean
  onClose: () => void
  // Where Edit Profile goes. Null hides the button (an admin with no Soldier record).
  editTo: string | null
  settingsTo: string
  unreadCount: number
  onOpenNotifications: () => void
}

// Drag the top of the card down this far (px) and let go to close it.
const CLOSE_DRAG = 110

// The mobile profile card: slides up from the bottom banner, Discord style. Who you
// are, your unit, recent activity, and the things you reach for (Settings, sign out).
export function ProfileSheet({ open, onClose, editTo, settingsTo, unreadCount, onOpenNotifications }: ProfileSheetProps) {
  const { session, soldier, unit, units, role } = useAuth()
  const navigate = useNavigate()
  const [tab, setTab] = useState<'main' | 'activity'>('main')
  const [activity, setActivity] = useState<Notification[] | null>(null)
  // Undefined while loading, null when there's none on record.
  const [lastAft, setLastAft] = useState<AftTest | null | undefined>(undefined)
  const [lastQual, setLastQual] = useState<WeaponsQualification | null | undefined>(undefined)
  const [unitInfo, setUnitInfo] = useState<UnitInfo | null>(null)
  const [dragY, setDragY] = useState(0)
  const [installOpen, setInstallOpen] = useState(false)
  const dragStart = useRef<number | null>(null)

  // Fresh each time it opens, so it never shows stale activity.
  useEffect(() => {
    if (!open || !session) return
    setTab('main')
    setActivity(null)
    let active = true
    listRecentNotifications(session.user.id)
      .then((rows) => active && setActivity(rows))
      .catch(() => active && setActivity([]))
    return () => {
      active = false
    }
  }, [open, session])

  useEffect(() => {
    if (!open || !unit) return
    let active = true
    getUnitInfo(unit.id)
      .then((info) => active && setUnitInfo(info))
      .catch(() => active && setUnitInfo(null))
    return () => {
      active = false
    }
  }, [open, unit])

  useEffect(() => {
    if (!open || !soldier) return
    let active = true
    listAftTestsForSoldier(soldier.id)
      .then((rows) => active && setLastAft(rows[0] ?? null))
      .catch(() => active && setLastAft(null))
    listWeaponsQualificationsForSoldier(soldier.id)
      .then((rows) => active && setLastQual(rows[0] ?? null))
      .catch(() => active && setLastQual(null))
    return () => {
      active = false
    }
  }, [open, soldier])

  // Escape closes it too (keyboard users).
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  function go(to: string) {
    onClose()
    navigate(to)
  }

  function onTouchStart(e: TouchEvent) {
    dragStart.current = e.touches[0].clientY
  }
  function onTouchMove(e: TouchEvent) {
    if (dragStart.current === null) return
    setDragY(Math.max(0, e.touches[0].clientY - dragStart.current))
  }
  function onTouchEnd() {
    if (dragY > CLOSE_DRAG) onClose()
    dragStart.current = null
    setDragY(0)
  }

  const initials = soldier
    ? `${soldier.first_name.charAt(0)}${soldier.last_name.charAt(0)}`.toUpperCase()
    : (session?.user.email?.[0] ?? '?').toUpperCase()
  const displayName = soldier ? `${soldier.rank} ${soldier.last_name}` : (session?.user.email ?? 'Signed in')
  const fullName = soldier
    ? [soldier.first_name, soldier.middle_initial ? `${soldier.middle_initial}.` : null, soldier.last_name].filter(Boolean).join(' ')
    : null
  const position = soldier ? [soldier.platoon, soldier.squad, soldier.team].filter(Boolean).join(' · ') : ''
  const otherUnits = units.filter((u) => u.id !== unit?.id)
  const dragging = dragStart.current !== null

  return (
    <div className={`fixed inset-0 z-40 md:hidden ${open ? '' : 'pointer-events-none'}`} aria-hidden={!open}>
      <div
        className={`absolute inset-0 bg-black/60 transition-opacity duration-300 ${open ? 'opacity-100' : 'opacity-0'}`}
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Your profile"
        className={`absolute inset-x-0 bottom-0 flex h-[92dvh] flex-col overflow-hidden rounded-t-[22px] bg-surface shadow-lg ${
          dragging ? '' : 'transition-transform duration-300 ease-out'
        }`}
        style={{ transform: open ? `translateY(${dragY}px)` : 'translateY(100%)' }}
      >
        {/* Banner + avatar: also the drag handle. */}
        <div onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd} className="relative flex-shrink-0 touch-none">
          <div className="h-[104px] bg-accent" />
          <div className="absolute left-1/2 top-2 h-1 w-10 -translate-x-1/2 rounded-full bg-black/25" />
          <button
            onClick={onClose}
            aria-label="Close"
            className="absolute left-3 top-4 flex h-9 w-9 items-center justify-center rounded-xl bg-black/35 text-white"
          >
            <IconClose className="h-5 w-5" />
          </button>
          <div className="absolute left-4 top-[56px]">
            {soldier?.avatar_url ? (
              <img
                src={soldier.avatar_url}
                alt=""
                className="h-[92px] w-[92px] rounded-full border-[6px] border-surface object-cover"
              />
            ) : (
              <div className="flex h-[92px] w-[92px] items-center justify-center rounded-full border-[6px] border-surface bg-accent-soft font-display text-[28px] font-bold text-accent">
                {initials}
              </div>
            )}
          </div>
          <div className="h-[52px]" />
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-32">
          <div className="mt-1 font-display text-[24px] font-bold uppercase leading-tight tracking-wide text-ink">{displayName}</div>
          {fullName && <div className="text-sm text-ink-dim">{fullName}</div>}
          <div className="mt-2 flex flex-wrap gap-1.5">
            {unit && <Chip>{unit.name}</Chip>}
            <Chip>{role === 'admin' ? 'Admin' : 'Soldier'}</Chip>
            {soldier?.is_nco && <Chip>NCO</Chip>}
            {position && <Chip>{position}</Chip>}
          </div>

          {editTo && (
            <button
              onClick={() => go(editTo)}
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-accent py-3 text-sm font-bold text-accent-ink active:opacity-90"
            >
              <IconPencil className="h-[18px] w-[18px]" />
              Edit Profile
            </button>
          )}

          <div className="mt-4 flex border-b border-line">
            {(['main', 'activity'] as const).map((t) => (
              <button
                key={t}
                onClick={() => setTab(t)}
                className={`flex-1 border-b-2 py-2.5 text-sm font-semibold ${
                  tab === t ? 'border-accent text-accent' : 'border-transparent text-ink-muted'
                }`}
              >
                {t === 'main' ? 'Main' : 'Activity'}
              </button>
            ))}
          </div>

          {tab === 'main' ? (
            <div className="mt-4 flex flex-col gap-3">
              {/* Keyed on open so it's hidden again every time the card opens. */}
              {soldier?.dod_id && <Edipi key={String(open)} value={soldier.dod_id} />}
              {unit && (
                <UnitInfoBox
                  name={unit.name}
                  info={unitInfo}
                  onAdd={role === 'admin' ? () => go(settingsTo) : null}
                />
              )}
              {soldier && (
                <Card>
                  <Fact label="Date of Rank" value={soldier.date_of_rank ? formatDate(soldier.date_of_rank) : null} />
                  <DateFact label="ETS" date={soldier.ets_date} warnDays={ETS_WARNING_DAYS} pastWord="passed" />
                  <DateFact label="CAC Expires" date={soldier.cac_expiration_date} warnDays={CAC_WARNING_DAYS} pastWord="expired" />
                </Card>
              )}
              {soldier && lastAft !== undefined && lastQual !== undefined && (
                <Card>
                  {lastAft ? (
                    <>
                      <Fact
                        label="Last AFT"
                        value={[
                          lastAft.total_points != null ? `${lastAft.total_points} pts` : null,
                          lastAft.overall_result ? AFT_RESULT_LABEL[lastAft.overall_result] : null,
                          formatDate(lastAft.test_date),
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                        tone={lastAft.overall_result === 'nogo' ? 'bad' : undefined}
                      />
                      <DateFact label="Next AFT Due" date={aftDueDate(lastAft.test_date)} warnDays={AFT_WARNING_DAYS} pastWord="overdue" />
                    </>
                  ) : (
                    <Fact label="Last AFT" value="None on record" />
                  )}
                  {lastQual ? (
                    <>
                      <Fact
                        label="Last Weapons Qual"
                        value={[
                          lastQual.qualification_rating ? WEAPONS_QUAL_RATING_LABEL[lastQual.qualification_rating] : null,
                          lastQual.weapon_type,
                          formatDate(lastQual.qual_date),
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                        tone={lastQual.qualification_rating === 'unqualified' ? 'bad' : undefined}
                      />
                      <DateFact
                        label="Next Qual Due"
                        date={weaponsQualDueDate(lastQual.qual_date)}
                        warnDays={WEAPONS_QUAL_WARNING_DAYS}
                        pastWord="overdue"
                      />
                    </>
                  ) : (
                    <Fact label="Last Weapons Qual" value="None on record" />
                  )}
                </Card>
              )}
              {soldier && (soldier.blood_type || soldier.emergency_contact_name) && (
                <Card>
                  <Fact label="Blood Type" value={soldier.blood_type} />
                  <Fact
                    label="Emergency Contact"
                    value={
                      soldier.emergency_contact_name
                        ? [soldier.emergency_contact_name, soldier.emergency_contact_relationship].filter(Boolean).join(' · ')
                        : null
                    }
                  />
                  <Fact label="Their Phone" value={soldier.emergency_contact_phone} />
                </Card>
              )}
              <Card>
                <Fact label="Military Email" value={soldier?.mil_email ?? null} />
                <Fact label="Phone" value={soldier?.phone_number ?? null} />
                <Fact label="Signed in as" value={session?.user.email ?? null} />
              </Card>
              {soldier && (
                <div>
                  <div className="mb-1 text-sm font-semibold text-ink">In ATLAS Since</div>
                  <div className="text-sm text-ink-dim">{formatDate(soldier.created_at.slice(0, 10))}</div>
                </div>
              )}
              {otherUnits.length > 0 && (
                <div>
                  <div className="mb-2 text-sm font-semibold text-ink">Your Other Units</div>
                  <Card>
                    {otherUnits.map((u) => (
                      <button
                        key={u.id}
                        onClick={() => switchActiveUnit(u.id)}
                        className="flex w-full items-center justify-between py-2.5 text-left text-sm text-ink"
                      >
                        <span>
                          {u.name}
                          <span className="text-ink-muted"> · {u.is_admin ? 'Admin' : 'Soldier'}</span>
                        </span>
                        <span className="flex items-center gap-1 text-xs font-bold text-accent">
                          <IconSwap className="h-4 w-4" /> SWITCH
                        </span>
                      </button>
                    ))}
                  </Card>
                </div>
              )}
            </div>
          ) : (
            <div className="mt-4">
              {activity === null ? (
                <p className="py-6 text-center text-sm text-ink-muted">Loading…</p>
              ) : activity.length === 0 ? (
                <p className="py-6 text-center text-sm text-ink-muted">Nothing yet. Updates on your requests show up here.</p>
              ) : (
                <Card>
                  {activity.map((n) => (
                    <button
                      key={n.id}
                      onClick={() => n.link && go(n.link)}
                      className="flex w-full items-start gap-3 py-3 text-left"
                    >
                      <span className={`mt-1.5 h-2 w-2 flex-shrink-0 rounded-full ${n.read ? 'bg-transparent' : 'bg-accent'}`} />
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-semibold text-ink">{n.title}</span>
                        <span className="block text-xs text-ink-muted">{n.body}</span>
                      </span>
                      <span className="flex-shrink-0 text-[11px] text-ink-faint">{timeAgo(n.created_at)}</span>
                    </button>
                  ))}
                </Card>
              )}
            </div>
          )}
        </div>

        {/* Floating dock, like the quick actions on Discord's profile card. */}
        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 flex justify-center px-4"
          style={{ paddingBottom: 'calc(0.875rem + env(safe-area-inset-bottom))' }}
        >
          <div className="pointer-events-auto flex gap-1 rounded-2xl border border-line bg-surface-raised px-2 py-1.5 shadow-lg">
            <DockButton
              label="Alerts"
              onClick={() => {
                onClose()
                onOpenNotifications()
              }}
              badge={unreadCount}
            >
              <IconBell className="h-6 w-6" />
            </DockButton>
            {canInstall() && (
              <DockButton
                label="Install"
                onClick={() => {
                  onClose()
                  // One tap where the browser allows it; picture steps otherwise.
                  if (canPromptInstall()) promptInstall().catch(() => setInstallOpen(true))
                  else setInstallOpen(true)
                }}
              >
                <img src={`${import.meta.env.BASE_URL}icon-192.png`} alt="" className="h-6 w-6 rounded-md" />
              </DockButton>
            )}
            <DockButton label="Settings" onClick={() => go(settingsTo)}>
              <IconSettings className="h-6 w-6" />
            </DockButton>
            <DockButton label="Sign Out" onClick={() => signOut()}>
              <IconSignOut className="h-6 w-6" />
            </DockButton>
          </div>
        </div>
      </div>
      {installOpen && <InstallSheet onClose={() => setInstallOpen(false)} />}
    </div>
  )
}

function Chip({ children }: { children: ReactNode }) {
  return (
    <span className="rounded-lg border border-line bg-surface-raised px-2 py-1 text-xs font-semibold text-ink-dim">{children}</span>
  )
}

function Card({ children }: { children: ReactNode }) {
  return <div className="divide-y divide-line-soft rounded-2xl bg-surface-raised px-4 py-1">{children}</div>
}

// The unit's UIC and address, for forms. Admins see a prompt to fill it in if it's empty;
// Soldiers see nothing until it is.
function UnitInfoBox({ name, info, onAdd }: { name: string; info: UnitInfo | null; onAdd: (() => void) | null }) {
  const [copied, setCopied] = useState<'uic' | 'address' | null>(null)
  const address = info ? unitAddressLine(info) : ''

  if (!info?.uic && !address) {
    if (!onAdd) return null
    return (
      <button onClick={onAdd} className="rounded-2xl bg-surface-raised px-4 py-3.5 text-left text-sm">
        <span className="block font-semibold text-ink">Add your unit&rsquo;s UIC and address</span>
        <span className="block text-xs text-ink-muted">So everyone in {name} has it for forms. Tap to go to Settings.</span>
      </button>
    )
  }

  async function copy(what: 'uic' | 'address', text: string) {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(what)
      setTimeout(() => setCopied(null), 2000)
    } catch {
      // Still readable on screen.
    }
  }

  return (
    <div className="rounded-2xl bg-surface-raised px-4 py-3.5">
      <div className="text-sm font-semibold text-ink">{name}</div>
      {info?.uic && (
        <div className="mt-2 flex items-center gap-2">
          <span className="w-12 flex-shrink-0 text-xs text-ink-muted">UIC</span>
          <span className="flex-1 font-mono text-[20px] font-bold tracking-[0.12em] text-ink">{info.uic}</span>
          <button onClick={() => copy('uic', info.uic as string)} className="rounded-lg bg-accent px-3 py-2 text-xs font-bold tracking-wide text-accent-ink">
            {copied === 'uic' ? 'COPIED' : 'COPY'}
          </button>
        </div>
      )}
      {address && (
        <div className="mt-2 flex items-center gap-2">
          <span className="w-12 flex-shrink-0 text-xs text-ink-muted">Address</span>
          <a href={googleMapsUrl(address)} target="_blank" rel="noopener noreferrer" className="flex-1 text-sm font-medium text-accent-soft-ink">
            {address}
          </a>
          <button onClick={() => copy('address', address)} className="rounded-lg bg-neutral-bg px-3 py-2 text-xs font-bold tracking-wide text-neutral-ink">
            {copied === 'address' ? 'COPIED' : 'COPY'}
          </button>
        </div>
      )}
    </div>
  )
}

// Soldiers forget their EDIPI all the time. Hidden until tapped, in case someone is
// looking over their shoulder; Copy puts it straight onto the clipboard for forms.
function Edipi({ value }: { value: string }) {
  const [shown, setShown] = useState(false)
  const [copied, setCopied] = useState(false)
  const digits = value.replace(/\s/g, '')

  async function copy() {
    try {
      await navigator.clipboard.writeText(digits)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setShown(true)
    }
  }

  return (
    <div className="rounded-2xl bg-surface-raised px-4 py-3.5">
      <div className="text-sm font-semibold text-ink">EDIPI / DoD ID</div>
      <div className="text-xs text-ink-muted">The 10-digit number on the back of your CAC.</div>
      <div className="mt-2 flex items-center gap-2">
        <span className="flex-1 font-mono text-[22px] font-bold tracking-[0.12em] text-ink">
          {shown ? digits : `•••••• ${digits.slice(-4)}`}
        </span>
        <button
          onClick={() => setShown((v) => !v)}
          className="rounded-lg bg-neutral-bg px-3 py-2 text-xs font-bold tracking-wide text-neutral-ink"
        >
          {shown ? 'HIDE' : 'SHOW'}
        </button>
        <button onClick={copy} className="rounded-lg bg-accent px-3 py-2 text-xs font-bold tracking-wide text-accent-ink">
          {copied ? 'COPIED' : 'COPY'}
        </button>
      </div>
    </div>
  )
}

const TONE_TEXT = { warn: 'text-warn-ink', bad: 'text-bad-ink' } as const

function Fact({
  label,
  value,
  tone,
  note,
}: {
  label: string
  value: string | null
  tone?: 'warn' | 'bad'
  note?: string
}) {
  if (!value) return null
  return (
    <div className="flex items-center justify-between gap-3 py-2.5 text-sm">
      <span className="flex-shrink-0 text-ink-muted">{label}</span>
      <span className={`min-w-0 text-right font-medium ${tone ? TONE_TEXT[tone] : 'text-ink'}`}>
        <span className="block truncate">{value}</span>
        {note && <span className="block text-[11px] font-bold tracking-wide">{note}</span>}
      </span>
    </div>
  )
}

// A date that turns yellow as it gets close and red once it's passed, with the day count.
function DateFact({ label, date, warnDays, pastWord }: { label: string; date: string | null; warnDays: number; pastWord: string }) {
  if (!date) return null
  const flag = flagForDate(date, warnDays)
  const days = daysUntil(date)
  const note =
    flag === 'expired'
      ? `${pastWord.toUpperCase()} ${Math.abs(days)} DAY${Math.abs(days) === 1 ? '' : 'S'} AGO`
      : flag === 'soon'
        ? days === 0
          ? 'TODAY'
          : `IN ${days} DAY${days === 1 ? '' : 'S'}`
        : undefined
  return (
    <Fact label={label} value={formatDate(date)} tone={flag === 'expired' ? 'bad' : flag === 'soon' ? 'warn' : undefined} note={note} />
  )
}

function DockButton({ label, onClick, badge = 0, children }: { label: string; onClick: () => void; badge?: number; children: ReactNode }) {
  return (
    <button onClick={onClick} className="relative flex w-[72px] flex-col items-center gap-0.5 rounded-xl py-1.5 text-ink active:bg-line-soft">
      {children}
      {badge > 0 && (
        <span className="absolute right-4 top-0.5 flex h-[16px] min-w-[16px] items-center justify-center rounded-full border-2 border-surface-raised bg-warn-bg px-1 text-[9px] font-extrabold text-warn-ink">
          {badge}
        </span>
      )}
      <span className="text-[11px] font-semibold">{label}</span>
    </button>
  )
}

function timeAgo(iso: string) {
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60000)
  if (minutes < 1) return 'now'
  if (minutes < 60) return `${minutes}m`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours}h`
  const days = Math.round(hours / 24)
  if (days < 7) return `${days}d`
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}
