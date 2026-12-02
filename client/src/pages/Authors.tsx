import { BadgeCheck } from 'lucide-react'
import { Link } from 'react-router-dom'
import { EmptyState, ErrorState } from '../components/ui/States'
import { fetchAuthors } from '../lib/books'
import { useAsync } from '../lib/useAsync'

export default function Authors() {
  const { data, loading, error } = useAsync(() => fetchAuthors(60), 'authors')
  return (
    <div className="mx-auto max-w-6xl px-4 pt-12 sm:px-6">
      <h1 className="font-display text-4xl font-semibold text-ink">Authors</h1>
      <p className="mt-2 max-w-xl text-muted">The writers and publishers behind the books on BookNest.</p>
      <div className="mt-8">
        {loading ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" role="status" aria-label="Loading authors">
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="skeleton h-32 rounded-2xl" />
            ))}
          </div>
        ) : error ? (
          <ErrorState message={error} />
        ) : data && data.length > 0 ? (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {data.map((a) => (
              <li key={a.id}>
                <Link
                  to={`/explore?author=${a.id}`}
                  className="flex h-full gap-4 rounded-2xl border border-line bg-surface p-5 shadow-card transition-transform hover:-translate-y-1"
                >
                  <span className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-primary/15 font-display text-xl font-semibold text-link">
                    {a.display_name.charAt(0).toUpperCase()}
                  </span>
                  <span className="min-w-0">
                    <span className="flex items-center gap-1.5 font-semibold text-ink">
                      <span className="truncate">{a.display_name}</span>
                      {a.verified && <BadgeCheck size={16} className="shrink-0 text-primary" aria-label="Verified author" />}
                    </span>
                    {a.bio && <span className="mt-1 line-clamp-2 block text-sm text-muted">{a.bio}</span>}
                    <span className="mt-2 block text-sm font-medium text-link">
                      {a.count} {a.count === 1 ? 'book' : 'books'}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState title="No authors yet">Authors appear here once their first book is published.</EmptyState>
        )}
      </div>
    </div>
  )
}
