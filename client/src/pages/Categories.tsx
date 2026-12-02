import { Link } from 'react-router-dom'
import { EmptyState, ErrorState } from '../components/ui/States'
import { fetchCategories } from '../lib/books'
import { useAsync } from '../lib/useAsync'

export default function Categories() {
  const { data, loading, error } = useAsync(fetchCategories, 'categories')
  return (
    <div className="mx-auto max-w-6xl px-4 pt-12 sm:px-6">
      <h1 className="font-display text-4xl font-semibold text-ink">Categories</h1>
      <p className="mt-2 max-w-xl text-muted">Pick a shelf and start browsing.</p>
      <div className="mt-8">
        {loading ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" role="status" aria-label="Loading categories">
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="skeleton h-28 rounded-2xl" />
            ))}
          </div>
        ) : error ? (
          <ErrorState message={error} />
        ) : data && data.length > 0 ? (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {data.map((c) => (
              <li key={c.id}>
                <Link
                  to={`/explore?category=${c.slug}`}
                  className="block h-full rounded-2xl border border-line bg-surface p-5 shadow-card transition-transform hover:-translate-y-1"
                >
                  <h2 className="font-display text-xl font-semibold text-ink">{c.name}</h2>
                  {c.description && <p className="mt-1 text-sm text-muted">{c.description}</p>}
                  <p className="mt-3 text-sm font-medium text-link">
                    {c.count} {c.count === 1 ? 'book' : 'books'}
                  </p>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState title="No categories yet" />
        )}
      </div>
    </div>
  )
}
