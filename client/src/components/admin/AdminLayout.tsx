import { BarChart3, ClipboardCheck, CreditCard, Flag, Library, ShieldCheck, Tags, UserRound, Users } from 'lucide-react'
import { NavLink, Outlet } from 'react-router-dom'

const ITEMS = [
  { to: '/admin', label: 'Overview', icon: BarChart3, end: true },
  { to: '/admin/reviews', label: 'Review queue', icon: ClipboardCheck },
  { to: '/admin/books', label: 'All books', icon: Library },
  { to: '/admin/categories', label: 'Categories', icon: Tags },
  { to: '/admin/reports', label: 'Copyright reports', icon: Flag },
  { to: '/admin/users', label: 'Users', icon: Users },
  { to: '/admin/authors', label: 'Authors', icon: UserRound },
  { to: '/admin/subscriptions', label: 'Subscriptions', icon: CreditCard },
]

const cls = ({ isActive }: { isActive: boolean }) =>
  `flex shrink-0 items-center gap-2.5 whitespace-nowrap rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors ${
    isActive ? 'bg-secondary text-white' : 'text-muted hover:bg-surface-2 hover:text-ink'
  }`

export function AdminLayout() {
  return (
    <div className="mx-auto grid max-w-7xl grid-cols-[minmax(0,1fr)] gap-6 px-4 pt-10 sm:px-6 lg:grid-cols-[15rem_minmax(0,1fr)]">
      <aside className="min-w-0 lg:sticky lg:top-24 lg:self-start">
        <div className="mb-4 hidden items-center gap-3 lg:flex">
          <span className="grid h-10 w-10 place-items-center rounded-full bg-secondary/15 text-secondary">
            <ShieldCheck size={18} aria-hidden />
          </span>
          <p className="text-sm font-semibold text-ink">Administration</p>
        </div>
        <nav aria-label="Admin" className="-mx-4 flex gap-1 overflow-x-auto px-4 pb-1 lg:mx-0 lg:grid lg:overflow-visible lg:px-0">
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
