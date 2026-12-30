import type { ReactNode } from 'react'
import { useEffect, useRef, useState } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { signOut } from '../lib/pushNotifications'
import { useAuth } from '../hooks/useAuth'
import { NotificationBell, NotificationListPanel, useNotificationPanel } from './NotificationBell'
import { NavAvatar, NavList, SideNav } from './SideNav'
import type { NavItem, NavProfile } from './SideNav'
import { IconBell } from './icons'
import { UnitChangeNotice } from './UnitChangeNotice'
import { ProfileSheet } from './ProfileSheet'

interface LayoutProps {
  navItems: NavItem[]
  children: ReactNode
  // Bottom tab bars get cramped once a role has more than a handful of nav items
  // (admin's is up to 7) -- 'menu' swaps mobile nav for a hamburger dropdown instead.
  mobileNav?: 'tabs' | 'menu'
  // Shows the mobile profile banner (dashboard routes only -- see App.tsx), which opens
  // the profile card. This is the role's own profile page, or Settings for admin, who
  // has no profile page; it's dropped from the mobile menu since the card covers it.
  profileLink?: string
}

export function Layout({
  navItems,
  children,
  mobileNav = 'tabs',
  profileLink,
}: LayoutProps) {
  const { session, soldier, unit } = useAuth()
  const location = useLocation()
  const [menuOpen, setMenuOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const mainRef = useRef<HTMLElement>(null)
  const {
    open: notifSheetOpen,
    setOpen: setNotifSheetOpen,
    notifications,
    notificationsError,
    unreadCount,
    handleSelect: handleSelectNotification,
    handleMarkAllRead,
  } = useNotificationPanel()

  // Push drawer -- close if the user scrolls main content while it's open.
  useEffect(() => {
    if (!menuOpen) return
    const el = mainRef.current
    if (!el) return
    const close = () => setMenuOpen(false)
    el.addEventListener('scroll', close, { passive: true })
    return () => el.removeEventListener('scroll', close)
  }, [menuOpen])

  // Longest-prefix match against the current route -- gives detail sub-pages
  // (e.g. a Soldier's own page under /admin/roster/:id) the label of their
  // parent section rather than showing nothing.
  const activeItem = [...navItems]
    .filter((item) => location.pathname === item.to || location.pathname.startsWith(`${item.to}/`))
    .sort((a, b) => b.to.length - a.to.length)[0]

  const todayLabel = new Date().toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })

  // The mobile dropdown drops whatever profileLink points at -- the floating
  // profile banner is that entry now, so listing it again would be redundant.
  // Desktop's rail nav (no banner) keeps the full, unfiltered navItems.
  const mobileMenuItems = profileLink ? navItems.filter((item) => item.to !== profileLink) : navItems
  // Sign-out lives on the Settings page instead of the dropdown wherever a
  // role has one -- checked off navItems (not profileLink) since the banner
  // is now dashboard-only but Settings is reachable from every page.
  const hasSettingsPage = navItems.some((item) => item.to.endsWith('/settings'))

  const profileInitials = soldier
    ? `${soldier.first_name.charAt(0)}${soldier.last_name.charAt(0)}`.toUpperCase()
    : (session?.user.email?.[0] ?? '?').toUpperCase()
  const profileName = soldier ? `${soldier.rank} ${soldier.last_name}` : (session?.user.email ?? 'Signed in')
  const navProfile: NavProfile = {
    name: profileName,
    email: session?.user.email ?? '',
    initials: profileInitials,
    avatarUrl: soldier?.avatar_url,
  }

  return (
    <>
      {/* ===== Left push drawer — mobile, mobileNav='menu' only ===== */}
      {mobileNav === 'menu' && (
        <div
          className={`fixed inset-y-0 left-0 z-50 flex w-[280px] flex-col bg-rail shadow-2xl transition-transform duration-300 ease-out md:hidden ${
            menuOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          <div className="flex items-center gap-3 border-b border-rail-line p-4">
            <NavAvatar profile={navProfile} className="h-10 w-10 text-sm" />
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold text-ink">{profileName}</div>
              {navProfile.email !== profileName && (
                <div className="truncate text-[11px] text-ink-muted">{navProfile.email}</div>
              )}
            </div>
          </div>
          <NavList items={mobileMenuItems} onNavigate={() => setMenuOpen(false)} />
          {!hasSettingsPage && (
            <div className="border-t border-rail-line p-2.5">
              <button
                onClick={() => signOut()}
                className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2.5 text-[13px] font-semibold tracking-wide text-bad-ink hover:bg-rail-hover"
              >
                SIGN OUT
              </button>
            </div>
          )}
        </div>
      )}

      {/* Tap-to-close — covers the visible app slice when the drawer is open */}
      {menuOpen && mobileNav === 'menu' && (
        <div
          className="fixed inset-y-0 right-0 z-40 md:hidden"
          style={{ left: '280px' }}
          onClick={() => setMenuOpen(false)}
        />
      )}

    {/* Two height classes on one element don't reliably cascade in class-list
        order -- an inline style is the only way to guarantee 100dvh wins where
        supported, with the h-screen class as an automatic 100vh fallback where
        it isn't (an unsupported inline value is dropped, not just ignored, so
        it falls through to the class). Without this, mobile Safari's 100vh
        (which includes the area behind its address bar) can end up taller than
        what's actually visible, pushing the sticky bottom banner off-screen. */}
    <div
      className="flex h-screen flex-col overflow-hidden bg-surface text-ink md:flex-row"
      style={{
        height: '100dvh',
        transform: menuOpen && mobileNav === 'menu' ? 'translateX(280px)' : 'translateX(0)',
        transition: 'transform 300ms ease-out',
      }}
    >
      {/* ===== Mobile header (branding + actions) -- desktop uses the rail + topbar below ===== */}
      <header className="sticky top-0 z-30 flex h-[60px] flex-shrink-0 items-center gap-3 border-b border-line bg-surface-raised px-4 md:hidden">
        {mobileNav === 'menu' && (
          <button
            onClick={() => setMenuOpen((v) => !v)}
            aria-label="Open menu"
            className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-md text-ink-dim hover:bg-line-soft"
          >
            <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M4 6h16M4 12h16M4 18h16" strokeLinecap="round" />
            </svg>
          </button>
        )}
        <div className="min-w-0 flex-1">
          <img src={`${import.meta.env.BASE_URL}atlas-wordmark-dark.png`} alt="ATLAS" data-page-logo className="h-5 w-auto" />
          <div className="truncate text-[11px] tracking-wide text-ink-muted">{unit?.name.toUpperCase()}</div>
        </div>
        <div className="flex flex-shrink-0 items-center gap-2">
          {!profileLink && <NotificationBell />}
          {mobileNav !== 'menu' && (
            <button
              onClick={() => signOut()}
              className="rounded-md bg-neutral-bg px-3 py-1.5 text-xs font-semibold tracking-wide text-neutral-ink transition-colors hover:bg-line"
            >
              SIGN OUT
            </button>
          )}
        </div>
      </header>

      {/* ===== Desktop command rail ===== */}
      <SideNav items={navItems} profile={navProfile} />

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {/* ===== Desktop topbar ===== */}
        <div className="hidden h-14 flex-shrink-0 items-center gap-3.5 border-b border-line bg-surface-raised px-7 md:flex">
          {activeItem && (
            <div className="font-display text-xl font-semibold uppercase tracking-wide text-ink">{activeItem.label}</div>
          )}
          <div className="border-l border-line pl-3.5 text-sm text-ink-dim">{todayLabel}</div>
          <div className="ml-auto flex items-center gap-2.5">
            <NotificationBell />
            <button
              onClick={() => signOut()}
              className="rounded-md bg-neutral-bg px-3 py-1.5 text-xs font-semibold tracking-wide text-neutral-ink transition-colors hover:bg-line"
            >
              SIGN OUT
            </button>
          </div>
        </div>

        <main
          ref={mainRef}
          className={`min-w-0 flex-1 overflow-y-auto overscroll-none px-4 py-4 sm:px-7 sm:py-7 md:pb-7 ${
            mobileNav === 'tabs' || profileLink ? 'pb-24' : ''
          }`}
        >
          <UnitChangeNotice />
          {children}
        </main>
      </div>

      {profileLink && (
        <div
          className="sticky bottom-0 z-20 flex-shrink-0 px-2.5 pt-1.5 md:hidden"
          style={{ paddingBottom: 'calc(0.625rem + env(safe-area-inset-bottom))' }}
        >
          <div
            role="button"
            tabIndex={0}
            aria-label="Open your profile"
            aria-expanded={profileOpen}
            onClick={() => setProfileOpen(true)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                setProfileOpen(true)
              }
            }}
            className="flex cursor-pointer items-center gap-2.5 rounded-[18px] border border-line bg-surface-raised px-3 py-2.5 shadow-lg transition-colors active:bg-line-soft"
          >
            {soldier?.avatar_url ? (
              <img
                src={soldier.avatar_url}
                alt=""
                className="h-[38px] w-[38px] flex-shrink-0 rounded-full object-cover shadow-[0_0_0_2px_var(--color-accent)]"
              />
            ) : (
              <div className="flex h-[38px] w-[38px] flex-shrink-0 items-center justify-center rounded-full bg-accent-soft font-display text-[13.5px] font-bold text-accent shadow-[0_0_0_2px_var(--color-accent)]">
                {profileInitials}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <div className="truncate font-display text-[13.5px] font-bold uppercase tracking-wide text-ink">
                {profileName}
              </div>
              <div className="text-[11px] text-ink-muted">Tap for your profile</div>
            </div>
            <button
              onClick={(e) => {
                e.preventDefault()
                e.stopPropagation()
                setNotifSheetOpen((v) => !v)
              }}
              aria-label="Notifications"
              aria-expanded={notifSheetOpen}
              className="relative flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full text-ink-dim"
            >
              <IconBell className="h-6 w-6" />
              {unreadCount > 0 && (
                <span className="absolute -right-0.5 -top-0.5 flex h-[15px] min-w-[15px] items-center justify-center rounded-full border-2 border-surface-raised bg-warn-bg px-1 text-[9px] font-extrabold text-warn-ink">
                  {unreadCount}
                </span>
              )}
            </button>
          </div>
        </div>
      )}

      {profileLink && (
        <ProfileSheet
          open={profileOpen}
          onClose={() => setProfileOpen(false)}
          editTo={profileLink.endsWith('/profile') ? profileLink : soldier ? `/admin/roster/${soldier.id}` : null}
          settingsTo={navItems.find((item) => item.to.endsWith('/settings'))?.to ?? profileLink}
          unreadCount={unreadCount}
          onOpenNotifications={() => setNotifSheetOpen(true)}
        />
      )}

      {/* Bottom sheet -- kept mounted (not conditionally rendered) so the
          translate-y transition actually animates on open, instead of the
          panel just appearing already in its open position. */}
      {profileLink && (
        <div
          className={`fixed inset-0 z-40 md:hidden ${notifSheetOpen ? '' : 'pointer-events-none'}`}
          aria-hidden={!notifSheetOpen}
        >
          <div
            className={`absolute inset-0 bg-black/50 transition-opacity duration-300 ${
              notifSheetOpen ? 'opacity-100' : 'opacity-0'
            }`}
            onClick={() => setNotifSheetOpen(false)}
          />
          <div
            className={`absolute inset-x-0 bottom-0 flex max-h-[75vh] flex-col overflow-hidden rounded-t-2xl border-t border-line bg-surface-raised shadow-lg transition-transform duration-300 ease-out ${
              notifSheetOpen ? 'translate-y-0' : 'translate-y-full'
            }`}
          >
            <div className="mx-auto mt-2.5 h-1 w-10 flex-shrink-0 rounded-full bg-line" />
            <NotificationListPanel
              notifications={notifications}
              notificationsError={notificationsError}
              unreadCount={unreadCount}
              onSelect={handleSelectNotification}
              onMarkAllRead={handleMarkAllRead}
            />
          </div>
        </div>
      )}

      {mobileNav === 'tabs' && (
        <nav
          className="sticky bottom-0 z-20 flex flex-shrink-0 border-t border-line bg-surface-raised md:hidden"
          style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
        >
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `flex flex-1 flex-col items-center justify-center gap-0.5 py-2.5 text-[10px] font-semibold tracking-wide ${
                  isActive ? 'text-accent' : 'text-ink-muted'
                }`
              }
            >
              {item.icon}
              {item.shortLabel ?? item.label}
            </NavLink>
          ))}
        </nav>
      )}
    </div>
    </>
  )
}
