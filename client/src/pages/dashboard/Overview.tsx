import { BookCheck, BookMarked, BookOpenText, PenLine } from 'lucide-react'
import type { ComponentType } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../app/auth-context'
import { ShelfList } from '../../components/dashboard/Shelf'
import { EmptyState, ErrorState } from '../../components/ui/States'
import { fetchShelf, fetchStats } from '../../lib/dashboard'
import { useAsync } from '../../lib/useAsync'

function StatCard({ icon: Icon, label, value, to }: { icon: ComponentType<{ size?: number; 'aria-hidden'?: boolean }>; label: string; value: number | string; to: string }) {
  return (
    <Link to={to} className="rounded-2xl border border-line bg-surface p-4 shadow-card transition-transform hover:-translate-y-0.5">
      <span className="grid h-9 w-9 place-items-center rounded-full bg-primary/12 text-link">
        <Icon size={18} aria-hidden />
      </span>
      <p className="mt-3 font-display text-3xl font-semibold tabular-nums text-ink">{value}</p>
      <p className="text-sm text-muted">{label}</p>
    </Link>
  )
}

export default function Overview() {
  const { user, profile } = useAuth()
  const userId = user?.id ?? ''
  const stats = useAsync(() => fetchStats(userId), `stats:${userId}`)
  const cont = useAsync(() => fetchShelf('continue', userId, 4), `continue:${userId}`)
  const viewed = useAsync(() => fetchShelf('viewed', userId, 5), `viewed:${userId}`)
  const first = (profile?.full_name || '').split(' ')[0]

  return (
    <div>
      <h1 className="font-display text-3xl font-semibold text-ink sm:text-4xl">{first ? `Welcome back, ${first}` : 'Welcome back'}</h1>
      <p className="mt-1 text-muted">Here is where your reading stands.</p>

      <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard icon={BookCheck} label="Books read" value={stats.data?.booksRead ?? '–'} to="/dashboard/history" />
        <StatCard icon={BookOpenText} label="In progress" value={stats.data?.inProgress ?? '–'} to="/dashboard/history" />
        <StatCard icon={BookMarked} label="Saved books" value={stats.data?.saved ?? '–'} to="/dashboard/library" />
        <StatCard icon={PenLine} label="Books uploaded" value={stats.data?.uploaded ?? '–'} to="/dashboard/books" />
      </div>
      {stats.error && <div className="mt-4"><ErrorState message={stats.error} /></div>}

      <h2 className="mt-10 font-display text-2xl font-semibold text-ink">Continue reading</h2>
      <div className="mt-4">
        {cont.loading ? (
          <div className="skeleton h-28 rounded-2xl" aria-hidden />
        ) : cont.error ? (
          <ErrorState message={cont.error} />
        ) : cont.data && cont.data.length > 0 ? (
          <ShelfList items={cont.data} showProgress dateLabel="Last read" />
        ) : (
          <EmptyState title="Nothing in progress">
            Open a book and your place is saved automatically. <Link to="/explore" className="font-medium text-link hover:underline">Browse books</Link>
          </EmptyState>
        )}
      </div>

      {viewed.data && viewed.data.length > 0 && (
        <>
          <h2 className="mt-10 font-display text-2xl font-semibold text-ink">Recently viewed</h2>
          <div className="mt-4">
            <ShelfList items={viewed.data} dateLabel="Viewed" />
          </div>
        </>
      )}
    </div>
  )
}
