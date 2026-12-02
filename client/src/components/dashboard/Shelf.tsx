import { X } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { ShelfItem } from '../../lib/dashboard'
import { BookCover } from '../books/BookCard'

interface Props {
  items: ShelfItem[]
  /** Show a remove button (library and favourites). */
  onRemove?: (bookId: string) => void
  showProgress?: boolean
  dateLabel: string
}

/** Horizontal book rows used by every dashboard list. */
export function ShelfList({ items, onRemove, showProgress, dateLabel }: Props) {
  return (
    <ul className="grid gap-3">
      {items.map(({ book, at, percent, finished }) => (
        <li key={book.id} className="flex items-center gap-4 rounded-2xl border border-line bg-surface p-3 shadow-card">
          <Link to={`/books/${book.slug}`} className="h-24 w-[4.5rem] shrink-0 overflow-hidden rounded-lg bg-surface-2" aria-label={`Open ${book.title}`}>
            <BookCover book={book} />
          </Link>
          <div className="min-w-0 flex-1">
            <Link to={`/books/${book.slug}`} className="line-clamp-1 font-display text-base font-semibold text-ink hover:text-link">
              {book.title}
            </Link>
            <p className="truncate text-sm text-muted">{book.author?.display_name ?? 'Unknown author'}</p>
            {showProgress && percent !== undefined && (
              <div className="mt-2 flex items-center gap-3">
                <div
                  className="h-1.5 w-full max-w-48 overflow-hidden rounded-full bg-surface-2"
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(percent)}
                  aria-label={`Progress in ${book.title}`}
                >
                  <div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, percent)}%` }} />
                </div>
                <span className="text-xs tabular-nums text-muted">{finished ? 'Finished' : `${Math.round(percent)}%`}</span>
              </div>
            )}
            {at && (
              <p className="mt-1 text-xs text-muted">
                {dateLabel} {new Date(at).toLocaleDateString()}
              </p>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {book.file_format && (
              <Link to={`/read/${book.slug}`} className="rounded-full bg-primary px-4 py-2 text-sm font-semibold text-white hover:opacity-90">
                {showProgress && percent && !finished ? 'Continue' : 'Read'}
              </Link>
            )}
            {onRemove && (
              <button
                type="button"
                onClick={() => onRemove(book.id)}
                aria-label={`Remove ${book.title}`}
                className="grid h-9 w-9 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-ink"
              >
                <X size={16} />
              </button>
            )}
          </div>
        </li>
      ))}
    </ul>
  )
}
