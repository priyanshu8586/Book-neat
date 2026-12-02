import { Plus } from 'lucide-react'
import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useAuth } from '../../app/auth-context'
import { StatusBadge } from '../../components/books/StatusBadge'
import { Alert, Button } from '../../components/ui/Form'
import { EmptyState, ErrorState, PageFallback } from '../../components/ui/States'
import { coverUrl } from '../../lib/books'
import { deleteBook, fetchMyBooks, getMyAuthor, type AuthorProfile, type MyBookRow } from '../../lib/authoring'
import { useAsync } from '../../lib/useAsync'

export default function MyBooks() {
  const { user } = useAuth()
  const userId = user?.id ?? ''
  const author = useAsync(() => getMyAuthor(userId), `author:${userId}`)

  if (author.loading) return <PageFallback />
  if (author.error) return <ErrorState message={author.error} />
  if (!author.data) {
    return (
      <div>
        <h1 className="font-display text-3xl font-semibold text-ink sm:text-4xl">My books</h1>
        <div className="mt-6">
          <EmptyState title="Become an author">
            Create an author profile to upload your books and submit them for publication.
            <div className="mt-4">
              <Link to="/dashboard/author" className="inline-block rounded-full bg-primary px-6 py-2.5 font-semibold text-white hover:opacity-90">
                Create author profile
              </Link>
            </div>
          </EmptyState>
        </div>
      </div>
    )
  }
  return <BookList author={author.data} />
}

function BookRow({ book, onDelete }: { book: MyBookRow; onDelete: (b: MyBookRow) => void }) {
  const [confirming, setConfirming] = useState(false)
  const img = coverUrl(book.cover_path)
  const editable = book.status === 'draft' || book.status === 'rejected'
  return (
    <li className="rounded-2xl border border-line bg-surface p-3 shadow-card">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="h-20 w-14 shrink-0 overflow-hidden rounded-lg bg-surface-2">
          {img ? <img src={img} alt="" className="h-full w-full object-cover" loading="lazy" /> : <div className="grid h-full place-items-center text-xs text-muted">No cover</div>}
        </div>
        <div className="min-w-0 flex-1 basis-40">
          <p className="truncate font-display text-base font-semibold text-ink">{book.title}</p>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <StatusBadge status={book.status} />
            <span className="text-xs text-muted">
              {book.is_premium ? 'Premium' : 'Free'}
              {book.file_format ? ` · ${book.file_format.toUpperCase()}` : ' · no file yet'}
            </span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {editable && (
            <Link to={`/dashboard/books/${book.id}/edit`} className="rounded-full border border-line px-4 py-2 text-sm font-semibold text-ink hover:bg-surface-2">
              {book.status === 'rejected' ? 'Fix & resubmit' : 'Edit'}
            </Link>
          )}
          {book.status === 'published' && (
            <Link to={`/books/${book.slug}`} className="rounded-full border border-line px-4 py-2 text-sm font-semibold text-ink hover:bg-surface-2">
              View
            </Link>
          )}
          {editable && !confirming && (
            <button type="button" onClick={() => setConfirming(true)} className="rounded-full px-3 py-2 text-sm font-medium text-red-500 hover:bg-red-500/10">
              Delete
            </button>
          )}
        </div>
      </div>
      {book.status === 'rejected' && (
        <p className="mt-3 rounded-xl bg-red-500/10 px-4 py-2.5 text-sm text-red-600 dark:text-red-300">
          <strong>Reviewer note:</strong> {book.rejection_note || 'No note was left. Please review your details and resubmit.'}
        </p>
      )}
      {confirming && (
        <div className="mt-3 flex flex-wrap items-center gap-3 rounded-xl bg-surface-2 px-4 py-3 text-sm">
          <span className="text-ink">Delete “{book.title}” and its files? This cannot be undone.</span>
          <Button type="button" className="!bg-red-600 !px-4 !py-1.5" onClick={() => onDelete(book)}>
            Yes, delete
          </Button>
          <Button type="button" variant="ghost" className="!px-4 !py-1.5" onClick={() => setConfirming(false)}>
            Keep it
          </Button>
        </div>
      )}
    </li>
  )
}

function BookList({ author }: { author: AuthorProfile }) {
  const location = useLocation()
  const notice = (location.state as { notice?: string } | null)?.notice
  const [version, setVersion] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const { data, loading, error: loadError } = useAsync(() => fetchMyBooks(author.id), `mybooks:${author.id}:${version}`)

  async function remove(book: MyBookRow) {
    setError(null)
    try {
      await deleteBook(book)
      setVersion((v) => v + 1)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not delete this book.')
    }
  }

  const published = data?.filter((b) => b.status === 'published') ?? []
  const others = data?.filter((b) => b.status !== 'published') ?? []

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-semibold text-ink sm:text-4xl">My books</h1>
          <p className="mt-1 text-muted">Upload a book, send it for review, and track its status.</p>
        </div>
        <Link to="/dashboard/books/new" className="inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-white hover:opacity-90">
          <Plus size={16} aria-hidden /> New book
        </Link>
      </div>

      <div className="mt-6 grid gap-6" aria-live="polite">
        {notice && <Alert kind="success">{notice}</Alert>}
        {error && <Alert kind="error">{error}</Alert>}
        {loading && !data ? (
          <div className="skeleton h-28 rounded-2xl" aria-hidden />
        ) : loadError ? (
          <ErrorState message={loadError} />
        ) : data && data.length === 0 ? (
          <EmptyState title="No books yet">Click “New book” to upload your first one.</EmptyState>
        ) : (
          <>
            <section>
              <h2 className="font-display text-xl font-semibold text-ink">Uploaded books</h2>
              <p className="text-sm text-muted">Drafts, books awaiting review, and books that need changes.</p>
              {others.length > 0 ? (
                <ul className="mt-3 grid gap-3">
                  {others.map((b) => (
                    <BookRow key={b.id} book={b} onDelete={remove} />
                  ))}
                </ul>
              ) : (
                <p className="mt-3 text-sm text-muted">Nothing waiting here.</p>
              )}
            </section>
            <section>
              <h2 className="font-display text-xl font-semibold text-ink">Published books</h2>
              {published.length > 0 ? (
                <ul className="mt-3 grid gap-3">
                  {published.map((b) => (
                    <BookRow key={b.id} book={b} onDelete={remove} />
                  ))}
                </ul>
              ) : (
                <p className="mt-3 text-sm text-muted">None yet. Published books appear here once an administrator approves them.</p>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  )
}
