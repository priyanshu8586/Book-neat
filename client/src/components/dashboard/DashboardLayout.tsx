import { BookMarked, BookOpen, Heart, History, LayoutDashboard, PenLine, Settings, UserRound } from 'lucide-react'
import { NavLink, Outlet } from 'react-router-dom'
import { useAuth } from '../../app/auth-context'

const ITEMS = [
  { to: '/dashboard', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/dashboard/library', label: 'My library', icon: BookMarked },
  { to: '/dashboard/favourites', label: 'Favourites', icon: Heart },
  { to: '/dashboard/history', label: 'Reading history', icon: History },
  { to: '/dashboard/books', label: 'My books', icon: PenLine },
  { to: '/dashboard/author', label: 'Author profile', icon: UserRound },
  { to: '/account', label: 'Account settings', icon: Settings },
]

const cls = ({ isActive }: { isActive: boolean }) =>
  `flex shrink-0 items-center gap-2.5 whitespace-nowrap rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors ${
    isActive ? 'bg-primary text-white' : 'text-muted hover:bg-surface-2 hover:text-ink'
  }`

/** Sidebar-first layout: a vertical menu on desktop, a scrolling pill row on phones. */
export function DashboardLayout() {
  const { profile, user } = useAuth()
  const name = profile?.full_name || user?.email || 'Reader'
  return (
    // minmax(0, 1fr): without it the single mobile column grows to fit the scrolling pill row and the whole page overflows sideways.
    <div className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] gap-6 px-4 pt-10 sm:px-6 lg:grid-cols-[15rem_minmax(0,1fr)]">
      <aside className="min-w-0 lg:sticky lg:top-24 lg:self-start">
        <div className="mb-4 hidden items-center gap-3 lg:flex">
          <span className="grid h-10 w-10 place-items-center rounded-full bg-primary/15 text-link">
            <BookOpen size={18} aria-hidden />
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-ink">{name}</p>
            <p className="text-xs text-muted">Your dashboard</p>
          </div>
        </div>
        <nav aria-label="Dashboard" className="-mx-4 flex gap-1 overflow-x-auto px-4 pb-1 lg:mx-0 lg:grid lg:overflow-visible lg:px-0">
          {ITEMS.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} className={cls}>
              <Icon size={17} aria-hidden /> {label}
            </NavLink>
          ))}
        </nav>
      </aside>
      <section className="min-w-0">
        <Outlet />
      </section>
    </div>
  )
}
