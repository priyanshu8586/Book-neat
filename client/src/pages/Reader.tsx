import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useAuth } from '../app/auth-context'
import type { ReaderProps } from '../components/reader/types'
import { Alert } from '../components/ui/Form'
import { PageFallback } from '../components/ui/States'
import { ApiError, api } from '../lib/api'
import { getBookBySlug } from '../lib/books'
import { EMPTY_STATE, loadProgress, saveProgress, type Bookmark, type ReadingState } from '../lib/progress'
import { useAsync } from '../lib/useAsync'

// Each format's reader (and its heavy library) is only downloaded when that format is opened.
const PdfReader = lazy(() => import('../components/reader/PdfReader'))
const EpubReader = lazy(() => import('../components/reader/EpubReader'))

interface Loaded {
  bookId: string
  title: string
  slug: string
  url: string
  format: 'pdf' | 'epub'
  state: ReadingState
}

const SAVE_DELAY_MS = 1500

export default function Reader() {
  const { slug = '' } = useParams()
  const { user } = useAuth()
  const userId = user?.id ?? ''

  const { data, error, loading } = useAsync<Loaded | { denied: string; slug: string; code: string }>(async () => {
    const book = await getBookBySlug(slug)
    if (!book) throw new Error('This book could not be found.')
    try {
      const [signed, state] = await Promise.all([
        api<{ url: string; format: 'pdf' | 'epub' }>(`/books/${book.id}/read-url`, { auth: true }),
        loadProgress(userId, book.id),
      ])
      return { bookId: book.id, title: book.title, slug: book.slug, url: signed.url, format: signed.format, state }
    } catch (e) {
      if (e instanceof ApiError && (e.status === 403 || e.status === 404)) return { denied: e.message, slug: book.slug, code: e.code }
      throw e
    }
  }, `${slug}:${userId}`)

  if (loading) return <PageFallback />
  if (error) {
    return (
      <div className="mx-auto max-w-lg px-4 pt-16">
        <Alert kind="error">{error}</Alert>
        <Link to="/explore" className="mt-4 inline-block font-medium text-link hover:underline">
          Back to all books
        </Link>
      </div>
    )
  }
  if (!data) return null
  if ('denied' in data) {
    return (
      <div className="mx-auto max-w-lg px-4 pt-16 text-center">
        <h1 className="font-display text-3xl font-semibold text-ink">
          {data.code === 'subscription_required' ? 'A plan is needed for this book' : "You can't read this book"}
        </h1>
        <p className="mt-3 text-muted">{data.denied}</p>
        {data.code === 'subscription_required' && (
          <Link to="/plans" className="mt-6 mr-3 inline-block rounded-full bg-primary px-6 py-2.5 font-medium text-white hover:opacity-90">
            View plans
          </Link>
        )}
        <Link to={`/books/${data.slug}`} className="mt-6 inline-block rounded-full bg-primary px-6 py-2.5 font-medium text-white hover:opacity-90">
          Back to book
        </Link>
      </div>
    )
  }
  return <ReaderSession key={data.bookId} loaded={data} userId={userId} />
}

/** Owns the saved reading state: debounced saves, and a final save when the reader closes. */
function ReaderSession({ loaded, userId }: { loaded: Loaded; userId: string }) {
  const stateRef = useRef<ReadingState>(loaded.state)
  const [bookmarks, setBookmarks] = useState<Bookmark[]>(loaded.state.bookmarks)
  const dirtyRef = useRef(false)
  const timerRef = useRef<number | undefined>(undefined)

  const flush = useCallback(() => {
    window.clearTimeout(timerRef.current)
    if (!dirtyRef.current) return
    dirtyRef.current = false
    void saveProgress(userId, loaded.bookId, stateRef.current).catch(() => {
      dirtyRef.current = true // try again on the next change
    })
  }, [userId, loaded.bookId])

  const schedule = useCallback(() => {
    dirtyRef.current = true
    window.clearTimeout(timerRef.current)
    timerRef.current = window.setTimeout(flush, SAVE_DELAY_MS)
  }, [flush])

  const onProgress = useCallback(
    (location: string, percent: number) => {
      // The very first report just echoes the saved place; do not rewrite it.
      if (location === stateRef.current.location && Math.abs(percent - stateRef.current.percent) < 0.01) return
      stateRef.current = { ...stateRef.current, location, percent, finished: stateRef.current.finished || percent >= 99 }
      schedule()
    },
    [schedule],
  )

  const onBookmarksChange = useCallback(
    (next: Bookmark[]) => {
      setBookmarks(next)
      stateRef.current = { ...stateRef.current, bookmarks: next }
      schedule()
    },
    [schedule],
  )

  // Save pending changes when the tab is hidden or the reader is closed.
  useEffect(() => {
    const onHide = () => document.visibilityState === 'hidden' && flush()
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('pagehide', flush)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('pagehide', flush)
      flush()
    }
  }, [flush])

  const props: ReaderProps = {
    title: loaded.title,
    backTo: `/books/${loaded.slug}`,
    url: loaded.url,
    initialLocation: loaded.state.location ?? EMPTY_STATE.location,
    bookmarks,
    onBookmarksChange,
    onProgress,
  }

  return (
    <div className="px-3 pt-4 sm:px-6">
      <Suspense fallback={<PageFallback />}>{loaded.format === 'epub' ? <EpubReader {...props} /> : <PdfReader {...props} />}</Suspense>
    </div>
  )
}
