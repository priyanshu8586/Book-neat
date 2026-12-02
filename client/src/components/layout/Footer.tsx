import { BookOpen } from 'lucide-react'
import { Link } from 'react-router-dom'

const COLUMNS = [
  {
    title: 'Read',
    links: [
      { to: '/explore', label: 'Explore books' },
      { to: '/categories', label: 'Categories' },
      { to: '/free-books', label: 'Free books' },
      { to: '/premium-books', label: 'Premium books' },
      { to: '/plans', label: 'Plans and pricing' },
    ],
  },
  {
    title: 'BookNest',
    links: [
      { to: '/authors', label: 'Authors' },
      { to: '/about', label: 'About us' },
      { to: '/contact', label: 'Contact us' },
    ],
  },
]

export function Footer() {
  return (
    <footer className="mt-24 border-t border-line bg-surface">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-[1.4fr_1fr_1fr]">
        <div>
          <Link to="/" className="flex items-center gap-2 font-display text-xl font-semibold text-ink">
            <span className="grid h-8 w-8 place-items-center rounded-full bg-primary text-white">
              <BookOpen size={17} aria-hidden />
            </span>
            BookNest
          </Link>
          <p className="mt-3 max-w-xs text-sm leading-relaxed text-muted">
            A digital home for readers and book lovers. Every title here is shared with the author's or
            publisher's permission.
          </p>
        </div>
        {COLUMNS.map((col) => (
          <nav key={col.title} aria-label={col.title}>
            <h2 className="text-sm font-semibold text-ink">{col.title}</h2>
            <ul className="mt-3 grid gap-2">
              {col.links.map((l) => (
                <li key={l.to}>
                  <Link to={l.to} className="text-sm text-muted transition-colors hover:text-link">
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>
      <div className="border-t border-line py-4 text-center text-xs text-muted">
        © {new Date().getFullYear()} BookNest. All rights reserved.
      </div>
    </footer>
  )
}
