import { Bell, BookOpen, CreditCard, LayoutDashboard, ShieldCheck, LogOut, Menu, Moon, Sun, User, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../app/auth-context'
import { useTheme } from '../../app/ThemeProvider'

const LINKS = [
  { to: '/', label: 'Home', end: true },
  { to: '/explore', label: 'Explore', end: true },
  { to: '/categories', label: 'Categories' },
  { to: '/free-books', label: 'Free' },
  { to: '/premium-books', label: 'Premium' },
  { to: '/authors', label: 'Authors' },
  { to: '/about', label: 'About' },
  { to: '/contact', label: 'Contact' },
]

const linkClass = ({ isActive }: { isActive: boolean }) =>
  `nav-link rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
    isActive ? 'bg-primary text-white' : 'text-muted hover:bg-surface-2 hover:text-ink'
  }`

function AccountMenu() {
  const { user, profile, signOut } = useAuth()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', esc)
    }
  }, [])

  const initial = (profile?.full_name || user?.email || '?').charAt(0).toUpperCase()

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Account menu"
        className="hover-lift grid h-9 w-9 place-items-center overflow-hidden rounded-full bg-primary/15 font-semibold text-link hover:ring-2 hover:ring-primary/40"
      >
        {profile?.avatar_url ? (
          <img src={profile.avatar_url} alt="" className="h-full w-full object-cover" />
        ) : (
          initial
        )}
      </button>
      {open && (
        <div
          role="menu"
          className="rise absolute right-0 mt-2 w-56 rounded-2xl border border-line bg-surface p-1.5 shadow-card"
        >
          <p className="truncate px-3 py-2 text-xs text-muted">{user?.email}</p>
          <Link
            role="menuitem"
            to="/dashboard"
            onClick={() => setOpen(false)}
            className="flex items-center gap-2 menu-item rounded-xl px-3 py-2 text-sm text-ink hover:bg-surface-2"
          >
            <LayoutDashboard size={16} aria-hidden /> Dashboard
          </Link>
          {profile?.role === 'admin' && (
            <Link role="menuitem" to="/admin" onClick={() => setOpen(false)} className="flex items-center gap-2 menu-item rounded-xl px-3 py-2 text-sm text-ink hover:bg-surface-2">
              <ShieldCheck size={16} aria-hidden /> Admin
            </Link>
          )}
          <Link role="menuitem" to="/notifications" onClick={() => setOpen(false)} className="flex items-center gap-2 menu-item rounded-xl px-3 py-2 text-sm text-ink hover:bg-surface-2">
            <Bell size={16} aria-hidden /> Notifications
          </Link>
          <Link
            role="menuitem"
            to="/account"
            onClick={() => setOpen(false)}
            className="flex items-center gap-2 menu-item rounded-xl px-3 py-2 text-sm text-ink hover:bg-surface-2"
          >
            <User size={16} aria-hidden /> Account
          </Link>
          <Link
            role="menuitem"
            to="/subscription"
            onClick={() => setOpen(false)}
            className="menu-item flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-ink hover:bg-surface-2"
          >
            <CreditCard size={16} aria-hidden /> Subscription
          </Link>
          <button
            role="menuitem"
            type="button"
            onClick={async () => {
              setOpen(false)
              await signOut()
              navigate('/')
            }}
            className="flex w-full items-center gap-2 menu-item rounded-xl px-3 py-2 text-left text-sm text-ink hover:bg-surface-2"
          >
            <LogOut size={16} aria-hidden /> Log out
          </button>
        </div>
      )}
    </div>
  )
}

export function Navbar() {
  const { theme, toggle } = useTheme()
  const { user, profile, loading, signOut } = useAuth()
  const [open, setOpen] = useState(false)
  const location = useLocation()
  const navigate = useNavigate()

  // Close the mobile menu whenever the route changes.
  useEffect(() => setOpen(false), [location.pathname])

  return (
    <header className="sticky top-3 z-40 px-3 sm:px-6">
      <nav
        aria-label="Main"
        className="mx-auto flex max-w-6xl items-center justify-between rounded-full border border-line bg-surface/85 py-2 pl-4 pr-2 shadow-card backdrop-blur"
      >
        <Link to="/" className="flex items-center gap-2 font-display text-xl font-semibold text-ink">
          <span className="grid h-8 w-8 place-items-center rounded-full bg-primary text-white">
            <BookOpen size={17} aria-hidden />
          </span>
          BookNest
        </Link>

        <ul className="hidden items-center gap-1 lg:flex">
          {LINKS.map((l) => (
            <li key={l.to}>
              <NavLink to={l.to} end={l.end} className={linkClass}>
                {l.label}
              </NavLink>
            </li>
          ))}
        </ul>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={toggle}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="hover-lift grid h-9 w-9 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-ink"
          >
            {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
          </button>

          {!loading &&
            (user ? (
              <AccountMenu />
            ) : (
              <div className="hidden items-center gap-1 sm:flex">
                <Link to="/login" className="hover-lift rounded-full px-3.5 py-1.5 text-sm font-medium text-ink hover:bg-surface-2">
                  Log in
                </Link>
                <Link to="/register" className="hover-lift rounded-full bg-primary px-4 py-1.5 text-sm font-semibold text-white hover:opacity-90">
                  Sign up
                </Link>
              </div>
            ))}

          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            aria-controls="mobile-menu"
            aria-label={open ? 'Close menu' : 'Open menu'}
            className="hover-lift grid h-9 w-9 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-ink lg:hidden"
          >
            {open ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </nav>

      {open && (
        <div
          id="mobile-menu"
          className="rise mx-auto mt-2 max-w-6xl rounded-3xl border border-line bg-surface p-3 shadow-card lg:hidden"
        >
          <ul className="grid gap-1">
            {LINKS.map((l) => (
              <li key={l.to}>
                <NavLink to={l.to} end={l.end} className={(s) => `${linkClass(s)} block !rounded-2xl !py-2.5`}>
                  {l.label}
                </NavLink>
              </li>
            ))}
            {!loading &&
              (user ? (
                <>
                  <li>
                    <NavLink to="/dashboard" className={(s) => `${linkClass(s)} block !rounded-2xl !py-2.5`}>
                      Dashboard
                    </NavLink>
                  </li>
                  {profile?.role === 'admin' && (
                    <li>
                      <NavLink to="/admin" className={(s) => `${linkClass(s)} block !rounded-2xl !py-2.5`}>Admin</NavLink>
                    </li>
                  )}
                  <li>
                    <NavLink to="/notifications" className={(s) => `${linkClass(s)} block !rounded-2xl !py-2.5`}>Notifications</NavLink>
                  </li>
                  <li>
                    <NavLink to="/account" className={(s) => `${linkClass(s)} block !rounded-2xl !py-2.5`}>
                      Account
                    </NavLink>
                  </li>
                  <li>
                    <NavLink to="/subscription" className={(s) => `${linkClass(s)} block !rounded-2xl !py-2.5`}>
                      Subscription
                    </NavLink>
                  </li>
                  <li>
                    <button
                      type="button"
                      onClick={async () => {
                        await signOut()
                        navigate('/')
                      }}
                      className="block w-full rounded-2xl px-3.5 py-2.5 text-left text-sm font-medium text-muted hover:bg-surface-2 hover:text-ink"
                    >
                      Log out
                    </button>
                  </li>
                </>
              ) : (
                <>
                  <li>
                    <NavLink to="/login" className={(s) => `${linkClass(s)} block !rounded-2xl !py-2.5`}>
                      Log in
                    </NavLink>
                  </li>
                  <li>
                    <NavLink to="/register" className={(s) => `${linkClass(s)} block !rounded-2xl !py-2.5`}>
                      Sign up
                    </NavLink>
                  </li>
                </>
              ))}
          </ul>
        </div>
      )}
    </header>
  )
}
