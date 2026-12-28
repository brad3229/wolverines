import type { ReactNode } from 'react'
import { useState } from 'react'
import { NavLink } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'

export interface NavItem {
  to: string
  label: string
  shortLabel?: string
  icon: ReactNode
  badge?: number
  // Consecutive items sharing a group render under a shared section label.
  // Items without one render flat (used for the Soldier nav, which is short
  // enough not to need sections).
  group?: string
}

export interface NavProfile {
  name: string
  email: string
  initials: string
  avatarUrl?: string | null
}

const COLLAPSED_KEY = 'atlas.navCollapsed'

// Layout remounts on every route change, so the choice has to live outside
// React state. Storage can throw (e.g. blocked site data) -- the rail then
// just falls back to expanded.
function readCollapsed(): boolean {
  try {
    return localStorage.getItem(COLLAPSED_KEY) === '1'
  } catch {
    return false
  }
}

function writeCollapsed(collapsed: boolean) {
  try {
    localStorage.setItem(COLLAPSED_KEY, collapsed ? '1' : '0')
  } catch {
    // Not remembered, but the toggle still works for this page.
  }
}

// Groups consecutive nav items that share a `group` value into sections,
// preserving order. Items with no group render under a null-named section.
function groupNavItems(items: NavItem[]): { name: string | null; items: NavItem[] }[] {
  const groups: { name: string | null; items: NavItem[] }[] = []
  for (const item of items) {
    const name = item.group ?? null
    const last = groups[groups.length - 1]
    if (last && last.name === name) {
      last.items.push(item)
    } else {
      groups.push({ name, items: [item] })
    }
  }
  return groups
}

// Collapsing crops the wordmark down to its red "A". The cut is slanted because
// the T's crossbar overhangs the A's foot. Same number of points in both so
// the browser can animate between them.
const LOGO_CLIP_FULL = 'polygon(0% 0%, 100% 0%, 100% 20%, 100% 100%, 0% 100%)'
const LOGO_CLIP_MARK = 'polygon(0% 0%, 20% 0%, 20% 20%, 28% 100%, 0% 100%)'

const FADE = 'transition-opacity duration-200 motion-reduce:transition-none'

interface NavListProps {
  items: NavItem[]
  collapsed?: boolean
  onNavigate?: () => void
  // Reports the hovered/focused link so the collapsed rail can label it.
  onHint?: (hint: { item: NavItem; top: number } | null) => void
}

// The links themselves, shared by the desktop rail and the mobile drawer.
// Icons keep the same position whether collapsed or not; collapsing only
// hides what's to the right of them.
export function NavList({ items, collapsed = false, onNavigate, onHint }: NavListProps) {
  const hidden = collapsed ? 'opacity-0' : 'opacity-100'

  function hint(item: NavItem, el: HTMLElement) {
    const rect = el.getBoundingClientRect()
    onHint?.({ item, top: rect.top + rect.height / 2 })
  }

  return (
    <div
      className="flex-1 overflow-y-auto overflow-x-hidden p-2.5 [scrollbar-width:none]"
      onScroll={() => onHint?.(null)}
    >
      {groupNavItems(items).map((group, gi) => (
        <div key={gi} className="mt-3 first:mt-0">
          {group.name && (
            <div className="relative mb-1 flex h-6 items-center whitespace-nowrap px-[13px]">
              <span className={`font-display text-[11px] font-medium uppercase tracking-[0.14em] text-ink-faint ${FADE} ${hidden}`}>
                {group.name}
              </span>
              {gi > 0 && (
                <span className={`absolute left-3 h-px w-5 bg-line ${FADE} ${collapsed ? 'opacity-100' : 'opacity-0'}`} />
              )}
            </div>
          )}
          {group.items.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={onNavigate}
              onMouseEnter={(e) => hint(item, e.currentTarget)}
              onMouseLeave={() => onHint?.(null)}
              onFocus={(e) => e.currentTarget.matches(':focus-visible') && hint(item, e.currentTarget)}
              onBlur={() => onHint?.(null)}
              className={({ isActive }) =>
                `relative mb-0.5 flex h-10 items-center gap-3 overflow-hidden whitespace-nowrap rounded-lg px-[13px] text-[13.5px] font-medium transition-colors before:absolute before:inset-y-2.5 before:left-0 before:w-[3px] before:rounded-r-full before:bg-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent ${
                  isActive
                    ? 'bg-accent-soft/60 text-ink before:opacity-100 [&_svg]:text-accent'
                    : 'text-ink-dim before:opacity-0 hover:bg-rail-hover hover:text-ink [&_svg]:text-ink-muted'
                }`
              }
            >
              {item.icon}
              <span className={`min-w-0 flex-1 truncate ${FADE} ${hidden}`}>{item.label}</span>
              {!!item.badge && (
                <>
                  <span
                    className={`flex h-5 min-w-5 flex-shrink-0 items-center justify-center rounded-full bg-warn-bg px-1.5 text-[11px] font-bold tabular-nums text-warn-ink ${FADE} ${hidden}`}
                  >
                    {item.badge}
                  </span>
                  <span
                    className={`absolute left-[27px] top-[7px] h-2 w-2 rounded-full bg-warn-ink ring-2 ring-rail ${FADE} ${
                      collapsed ? 'opacity-100' : 'opacity-0'
                    }`}
                  />
                </>
              )}
            </NavLink>
          ))}
        </div>
      ))}
    </div>
  )
}

export function NavAvatar({ profile, className = '' }: { profile: NavProfile; className?: string }) {
  return profile.avatarUrl ? (
    <img src={profile.avatarUrl} alt="" className={`flex-shrink-0 rounded-full object-cover ${className}`} />
  ) : (
    <div
      className={`flex flex-shrink-0 items-center justify-center rounded-full bg-accent font-display font-bold text-accent-ink ${className}`}
    >
      {profile.initials}
    </div>
  )
}

export function SideNav({ items, profile }: { items: NavItem[]; profile: NavProfile }) {
  const { unit } = useAuth()
  const [collapsed, setCollapsed] = useState(readCollapsed)
  const [hint, setHint] = useState<{ item: NavItem; top: number } | null>(null)

  const profileTo = (
    items.find((item) => item.to.endsWith('/profile')) ?? items.find((item) => item.to.endsWith('/settings'))
  )?.to

  function toggle() {
    writeCollapsed(!collapsed)
    setCollapsed(!collapsed)
    setHint(null)
  }

  const profileContent = (
    <>
      <NavAvatar profile={profile} className="h-9 w-9 text-xs" />
      <div className={`min-w-0 flex-1 ${FADE} ${collapsed ? 'opacity-0' : 'opacity-100'}`}>
        <div className="truncate text-[13px] font-semibold text-ink">{profile.name}</div>
        {profile.email !== profile.name && <div className="truncate text-[11px] text-ink-muted">{profile.email}</div>}
      </div>
    </>
  )
  const profileClass = 'flex h-16 flex-shrink-0 items-center gap-3 overflow-hidden border-t border-rail-line px-3.5'

  return (
    <div
      className={`relative z-20 hidden flex-shrink-0 transition-[width] duration-200 ease-out motion-reduce:transition-none md:block ${
        collapsed ? 'w-16' : 'w-60'
      }`}
    >
      <nav aria-label="Main" className="flex h-full flex-col overflow-hidden bg-rail">
        {/* Same height as the topbar so their bottom borders line up. */}
        <div className="flex h-14 flex-shrink-0 flex-col justify-center border-b border-rail-line px-[22px]">
          <img
            src={`${import.meta.env.BASE_URL}atlas-wordmark-dark.png`}
            alt="ATLAS"
            data-page-logo
            style={{ clipPath: collapsed ? LOGO_CLIP_MARK : LOGO_CLIP_FULL }}
            className="h-5 w-auto max-w-none self-start transition-[clip-path] duration-200 ease-out motion-reduce:transition-none"
          />
          <div
            className={`overflow-hidden whitespace-nowrap text-[10px] leading-[15px] tracking-wide text-ink-muted transition-[height,opacity] duration-200 motion-reduce:transition-none ${
              collapsed ? 'h-0 opacity-0' : 'h-[15px] opacity-100'
            }`}
          >
            {unit?.name.toUpperCase()}
          </div>
        </div>

        <NavList items={items} collapsed={collapsed} onHint={collapsed ? setHint : undefined} />

        {profileTo ? (
          <NavLink to={profileTo} aria-label={`${profile.name}, account`} className={`${profileClass} transition-colors hover:bg-rail-hover`}>
            {profileContent}
          </NavLink>
        ) : (
          <div className={profileClass}>{profileContent}</div>
        )}
      </nav>

      <button
        type="button"
        onClick={toggle}
        aria-expanded={!collapsed}
        aria-label={collapsed ? 'Expand navigation' : 'Collapse navigation'}
        title={collapsed ? 'Expand' : 'Collapse'}
        className="absolute -right-3 top-11 flex h-6 w-6 items-center justify-center rounded-full border border-line bg-panel text-ink-dim transition-colors hover:border-accent hover:text-ink"
      >
        <svg
          viewBox="0 0 24 24"
          className={`h-3.5 w-3.5 transition-transform duration-200 motion-reduce:transition-none ${collapsed ? 'rotate-180' : ''}`}
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M15 6l-6 6 6 6" />
        </svg>
      </button>

      {collapsed && hint && (
        <div
          aria-hidden="true"
          style={{ top: hint.top }}
          className="pointer-events-none absolute left-[70px] flex -translate-y-1/2 items-center gap-2 whitespace-nowrap rounded-md border border-line bg-panel px-2.5 py-1.5 text-xs font-semibold text-ink shadow-lg"
        >
          {hint.item.label}
          {!!hint.item.badge && <span className="tabular-nums text-warn-ink">{hint.item.badge}</span>}
        </div>
      )}
    </div>
  )
}
