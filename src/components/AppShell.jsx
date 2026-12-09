import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import {
  BarChart3,
  CalendarCheck,
  CreditCard,
  ExternalLink,
  HelpCircle,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquareText,
  Settings,
  Tags,
  Users,
  X,
  Dumbbell,
  MoreHorizontal,
} from 'lucide-react'

import { useAuth, applyAccent } from '../app/AuthProvider'
import { Avatar, cx } from './ui'
import { publicUrl } from '../lib/storage'

const NAV = [
  { to: '/app', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/app/members', label: 'Members', icon: Users },
  { to: '/app/attendance', label: 'Attendance', icon: CalendarCheck },
  { to: '/app/payments', label: 'Payments', icon: CreditCard },
  { to: '/app/enquiries', label: 'Enquiries', icon: MessageSquareText },
  { to: '/app/plans', label: 'Plans', icon: Tags, owner: true },
  { to: '/app/reports', label: 'Reports', icon: BarChart3, owner: true },
  { to: '/app/audit', label: 'Audit log', icon: History, owner: true },
  { to: '/app/settings', label: 'Settings', icon: Settings, owner: true },
  { to: '/app/help', label: 'Help', icon: HelpCircle },
]

const MOBILE_NAV = NAV.slice(0, 4)

function Brand({ gym, settings }) {
  const logo = publicUrl(settings?.logo_path)

  return (
    <div className="flex items-center gap-3 px-2">
      {logo ? (
        <img
          src={logo}
          alt=""
          className="h-10 w-10 rounded-xl border border-line object-cover"
        />
      ) : (
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent font-display text-lg font-bold text-[#06110a]">
          {gym?.name?.[0] || 'G'}
        </div>
      )}

      <div className="min-w-0">
        <p className="truncate font-display text-sm font-bold text-ink">
          {gym?.name || 'GymOS'}
        </p>
        <p className="text-[11px] font-medium tracking-wide text-muted">
          GYM MANAGEMENT
        </p>
      </div>
    </div>
  )
}

function SidebarContent({ onNavigate }) {
  const { isOwner, gym, settings, signOut, profile, user, role } = useAuth()

  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-line/70 px-4 py-6">
        <Brand gym={gym} settings={settings} />
      </div>

      <div className="px-5 pb-2 pt-6">
        <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-muted/70">
          Workspace
        </p>
      </div>

      <nav
        className="flex-1 space-y-1 overflow-y-auto px-3 pb-4"
        aria-label="Main navigation"
      >
        {NAV.filter((item) => !item.owner || isOwner).map(
          ({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              onClick={onNavigate}
              className={({ isActive }) =>
                cx(
                  'group relative flex items-center gap-3 rounded-xl px-3.5 py-3 text-[13px] font-medium transition-all duration-200',
                  isActive
                    ? 'bg-accent/10 text-accent'
                    : 'text-muted hover:bg-raised hover:text-ink'
                )
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && (
                    <span className="absolute bottom-2 left-0 top-2 w-[3px] rounded-r-full bg-accent" />
                  )}

                  <Icon
                    className={cx(
                      'h-[18px] w-[18px] shrink-0 transition-colors',
                      isActive
                        ? 'text-accent'
                        : 'text-muted group-hover:text-ink'
                    )}
                  />

                  <span>{label}</span>
                </>
              )}
            </NavLink>
          )
        )}
      </nav>

      <div className="space-y-3 border-t border-line/70 p-4">
        <a
          href={`/g/${gym.slug}`}
          target="_blank"
          rel="noreferrer"
          className="flex items-center gap-3 rounded-xl px-3 py-3 text-xs font-medium text-muted transition-colors hover:bg-raised hover:text-ink"
        >
          <ExternalLink className="h-4 w-4" />
          View public website
        </a>

        <div className="flex items-center gap-3 rounded-xl border border-line/70 bg-raised/70 p-3">
          <Avatar
            name={profile?.full_name || user?.email}
            size="sm"
          />

          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold text-ink">
              {profile?.full_name || user?.email}
            </p>
            <p className="mt-0.5 text-[10px] capitalize text-muted">
              {role}
            </p>
          </div>

          <button
            onClick={signOut}
            className="rounded-lg p-2 text-muted transition-colors hover:bg-line hover:text-ink"
            aria-label="Sign out"
            title="Sign out"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  )
}

function MobileNav({ onMore }) {
  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-30 border-t border-line/80 bg-surface/95 px-2 pb-[max(env(safe-area-inset-bottom),8px)] pt-2 backdrop-blur-xl lg:hidden"
      aria-label="Mobile navigation"
    >
      <div className="mx-auto grid max-w-lg grid-cols-5">
        {MOBILE_NAV.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              cx(
                'flex min-w-0 flex-col items-center justify-center gap-1 rounded-xl py-2 text-[10px] font-medium transition-colors',
                isActive ? 'text-accent' : 'text-muted'
              )
            }
          >
            {({ isActive }) => (
              <>
                <span
                  className={cx(
                    'flex h-8 w-11 items-center justify-center rounded-xl transition-colors',
                    isActive && 'bg-accent/10'
                  )}
                >
                  <Icon className="h-[19px] w-[19px]" />
                </span>

                <span className="truncate">{label}</span>
              </>
            )}
          </NavLink>
        ))}

        <button
          onClick={onMore}
          className="flex min-w-0 flex-col items-center justify-center gap-1 rounded-xl py-2 text-[10px] font-medium text-muted transition-colors hover:text-ink"
          aria-label="More navigation options"
        >
          <span className="flex h-8 w-11 items-center justify-center rounded-xl">
            <MoreHorizontal className="h-[21px] w-[21px]" />
          </span>
          <span>More</span>
        </button>
      </div>
    </nav>
  )
}

export default function AppShell() {
  const [open, setOpen] = useState(false)

  const { settings, gym } = useAuth()
  const loc = useLocation()

  useEffect(() => {
    setOpen(false)
  }, [loc.pathname])

  useEffect(() => {
    applyAccent('#39ff6e')
  }, [])

  useEffect(() => {
    document.title = `${gym?.name || 'GymOS'} · GymOS`
  }, [gym])

  useEffect(() => {
    document.body.style.overflow = open ? 'hidden' : ''

    return () => {
      document.body.style.overflow = ''
    }
  }, [open])

  return (
    <div className="min-h-screen lg:pl-[260px]">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[260px] border-r border-line/70 bg-surface lg:block">
        <SidebarContent />
      </aside>

      {/* Mobile header */}
      <header className="sticky top-0 z-20 flex h-[62px] items-center justify-between border-b border-line/70 bg-bg/90 px-4 backdrop-blur-xl lg:hidden">
        <div className="flex min-w-0 items-center gap-3">
          {settings?.logo_path ? (
            <img
              src={publicUrl(settings.logo_path)}
              alt=""
              className="h-9 w-9 rounded-xl border border-line object-cover"
            />
          ) : (
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent text-[#06110a]">
              <Dumbbell className="h-5 w-5" />
            </div>
          )}

          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-ink">
              {gym?.name || 'GymOS'}
            </p>
            <p className="text-[10px] text-muted">GymOS Workspace</p>
          </div>
        </div>

        <button
          onClick={() => setOpen(true)}
          className="ml-3 rounded-xl border border-line bg-surface p-2.5 text-muted transition-colors hover:text-ink"
          aria-label="Open menu"
        >
          <Menu className="h-5 w-5" />
        </button>
      </header>

      {/* Mobile navigation drawer */}
      {open && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            className="absolute inset-0 bg-black/70 backdrop-blur-sm"
            onClick={() => setOpen(false)}
            aria-label="Close navigation"
          />

          <aside className="absolute inset-y-0 left-0 w-[290px] max-w-[88vw] border-r border-line bg-surface shadow-elevated">
            <button
              onClick={() => setOpen(false)}
              className="absolute right-3 top-4 z-10 rounded-lg p-2 text-muted hover:bg-raised hover:text-ink"
              aria-label="Close menu"
            >
              <X className="h-5 w-5" />
            </button>

            <SidebarContent onNavigate={() => setOpen(false)} />
          </aside>
        </div>
      )}

      {/* Main page content */}
      <main className="mx-auto min-h-[calc(100vh-62px)] max-w-[1600px] px-4 pb-28 pt-5 sm:px-6 lg:min-h-screen lg:px-8 lg:pb-10 lg:pt-8 xl:px-10">
        <Outlet />
      </main>

      {/* Mobile bottom navigation */}
      <MobileNav onMore={() => setOpen(true)} />
    </div>
  )
}