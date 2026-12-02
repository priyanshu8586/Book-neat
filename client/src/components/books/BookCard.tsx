import { Link } from 'react-router-dom'
import { coverUrl, formatPrice } from '../../lib/books'
import type { Book } from '../../lib/types'

const SPINES = [
  ['#6c63ff', '#8b5cf6'],
  ['#8b5cf6', '#c084fc'],
  ['#4f46e5', '#6c63ff'],
  ['#7c3aed', '#a78bfa'],
]

function spineFor(id: string) {
  let sum = 0
  for (const ch of id) sum += ch.charCodeAt(0)
  return SPINES[sum % SPINES.length]
}

export function BookCover({ book, className = '' }: { book: Book; className?: string }) {
  const url = coverUrl(book.cover_path)
  const [a, b] = spineFor(book.id)
  return url ? (
    <img
      src={url}
      alt={`Cover of ${book.title}`}
      loading="lazy"
      decoding="async"
      className={`h-full w-full object-cover ${className}`}
    />
  ) : (
    // @container: the title shrinks inside small covers (dashboard rows) and stays large on book cards.
    <div
      className={`@container grid h-full w-full place-items-center overflow-hidden p-2 text-center @min-[8rem]:p-4 ${className}`}
      style={{ background: `linear-gradient(145deg, ${a}, ${b})` }}
      aria-label={`Cover of ${book.title}`}
      role="img"
    >
      <span className="line-clamp-4 max-w-full break-words font-display text-[0.7rem] font-semibold leading-tight text-white drop-shadow @min-[8rem]:text-lg">
        {book.title}
      </span>
    </div>
  )
}

export function BookCard({ book }: { book: Book }) {
  const [a, b] = spineFor(book.id)
  return (
    <Link
      to={`/books/${book.slug}`}
      className="group relative flex flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-card transition-transform duration-300 hover:-translate-y-1"
    >
      {/* the "spine" along the left edge */}
      <span
        aria-hidden
        className="absolute inset-y-0 left-0 z-10 w-1.5"
        style={{ background: `linear-gradient(${a}, ${b})` }}
      />
      <div className="relative aspect-[3/4] overflow-hidden bg-surface-2">
        <BookCover book={book} className="transition-transform duration-500 group-hover:scale-105" />
        <span
          className={`absolute right-2 top-2 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
            book.is_premium ? 'bg-secondary text-white' : 'bg-white/90 text-slate-800'
          }`}
        >
          {formatPrice(book)}
        </span>
      </div>
      <div className="grid gap-1 p-4 pl-5">
        <h3 className="line-clamp-2 font-display text-base font-semibold leading-snug text-ink">{book.title}</h3>
        <p className="truncate text-sm text-muted">{book.author?.display_name ?? 'Unknown author'}</p>
        <p className="mt-1 text-xs uppercase tracking-wide text-muted">
          {[book.category?.name, book.file_format?.toUpperCase()].filter(Boolean).join(' · ')}
        </p>
      </div>
    </Link>
  )
}

export function BookGrid({ books }: { books: Book[] }) {
  return (
    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
      {books.map((b) => (
        <BookCard key={b.id} book={b} />
      ))}
    </div>
  )
}
