import { Link } from 'react-router-dom'
import { adminGet, type Stats } from '../../lib/admin'
import { ErrorState } from '../../components/ui/States'
import { PageTitle } from '../../components/admin/parts'
import { useAsync } from '../../lib/useAsync'

export default function AdminOverview() {
  const { data, loading, error } = useAsync(() => adminGet<Stats>('/stats'), 'admin-stats')
  const cards: { label: string; value: number | undefined; to: string; hot?: boolean }[] = [
    { label: 'Awaiting review', value: data?.pendingReviews, to: '/admin/reviews', hot: true },
    { label: 'Open copyright reports', value: data?.openReports, to: '/admin/reports', hot: true },
    { label: 'Published books', value: data?.publishedBooks, to: '/admin/books' },
    { label: 'Users', value: data?.users, to: '/admin/users' },
    { label: 'Authors', value: data?.authors, to: '/admin/authors' },
    { label: 'Paid subscriptions', value: data?.paidSubscriptions, to: '/admin/subscriptions' },
  ]
  return (
    <div>
      <PageTitle title="Admin overview" intro="What needs your attention right now." />
      {error ? (
        <div className="mt-6"><ErrorState message={error} /></div>
      ) : (
        <ul className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {cards.map((c) => (
            <li key={c.label}>
              <Link to={c.to} className={`block rounded-2xl border bg-surface p-5 shadow-card transition-transform hover:-translate-y-0.5 ${c.hot && (c.value ?? 0) > 0 ? 'border-amber-500/60' : 'border-line'}`}>
                <p className="text-sm text-muted">{c.label}</p>
                <p className="mt-1 font-display text-4xl font-semibold text-ink">{loading ? '…' : (c.value ?? 0)}</p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
