import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../app/auth-context'
import { ShelfList } from '../../components/dashboard/Shelf'
import { Alert } from '../../components/ui/Form'
import { EmptyState, ErrorState } from '../../components/ui/States'
import { fetchShelf, type ShelfKind } from '../../lib/dashboard'
import { setFavourite, setReadingList } from '../../lib/library'
import { useAsync } from '../../lib/useAsync'

const CONFIG = {
  library: { title: 'My library', intro: 'Books you saved to read later.', empty: 'Your reading list is empty.', dateLabel: 'Added', progress: false, removable: true },
  favourites: { title: 'Favourites', intro: 'The books you loved most.', empty: 'You have not favourited any books yet.', dateLabel: 'Added', progress: false, removable: true },
  history: { title: 'Reading history', intro: 'Every book you have opened, most recent first.', empty: 'You have not started reading anything yet.', dateLabel: 'Last read', progress: true, removable: false },
} as const

export default function ShelfPage({ kind }: { kind: Extract<ShelfKind, 'library' | 'favourites' | 'history'> }) {
  const { user } = useAuth()
  const userId = user?.id ?? ''
  const cfg = CONFIG[kind]
  const [version, setVersion] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const { data, loading, error: loadError } = useAsync(() => fetchShelf(kind, userId), `${kind}:${userId}:${version}`)

  async function remove(bookId: string) {
    setError(null)
    try {
      if (kind === 'favourites') await setFavourite(userId, bookId, false)
      else await setReadingList(userId, bookId, false)
      setVersion((v) => v + 1)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not remove that book.')
    }
  }

  return (
    <div>
      <h1 className="font-display text-3xl font-semibold text-ink sm:text-4xl">{cfg.title}</h1>
      <p className="mt-1 text-muted">{cfg.intro}</p>
      <div className="mt-6 grid gap-4" aria-live="polite">
        {error && <Alert kind="error">{error}</Alert>}
        {loading && !data ? (
          Array.from({ length: 3 }, (_, i) => <div key={i} className="skeleton h-28 rounded-2xl" aria-hidden />)
        ) : loadError ? (
          <ErrorState message={loadError} />
        ) : data && data.length > 0 ? (
          <ShelfList items={data} dateLabel={cfg.dateLabel} showProgress={cfg.progress} onRemove={cfg.removable ? remove : undefined} />
        ) : (
          <EmptyState title={cfg.empty}>
            <Link to="/explore" className="font-medium text-link hover:underline">Find something to read</Link>
          </EmptyState>
        )}
      </div>
    </div>
  )
}
