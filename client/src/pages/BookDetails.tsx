import { ArrowLeft, BookOpen, Calendar, FileText, Globe, Scale } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { BookActions } from '../components/books/BookActions'
import { BookCover } from '../components/books/BookCard'
import { ReportCopyright } from '../components/books/ReportCopyright'
import { Reviews } from '../components/books/Reviews'
import { ErrorState } from '../components/ui/States'
import { formatPrice, getBookBySlug, languageName } from '../lib/books'
import { useAsync } from '../lib/useAsync'

export default function BookDetails() {
  const { slug = '' } = useParams()
  const { data: book, loading, error } = useAsync(() => getBookBySlug(slug), slug)

  if (loading) {
    return (
      <div className="mx-auto grid max-w-5xl gap-10 px-4 pt-12 sm:px-6 md:grid-cols-[18rem_1fr]" role="status" aria-label="Loading book">
        <div className="skeleton aspect-[3/4] rounded-2xl" />
        <div className="grid content-start gap-4">
          <div className="skeleton h-10 w-3/4 rounded" />
          <div className="skeleton h-5 w-1/3 rounded" />
          <div className="skeleton h-32 w-full rounded" />
        </div>
      </div>
    )
  }
  if (error) return <div className="px-4 pt-16"><ErrorState message={error} /></div>
  if (!book) {
    return (
      <div className="mx-auto max-w-md px-4 pt-20 text-center">
        <h1 className="font-display text-3xl font-semibold text-ink">Book not found</h1>
        <p className="mt-2 text-muted">It may have been removed or isn't published yet.</p>
        <Link to="/explore" className="mt-6 inline-block rounded-full bg-primary px-6 py-2.5 font-medium text-white">
          Browse books
        </Link>
      </div>
    )
  }

  const facts = [
    { icon: Globe, label: 'Language', value: languageName(book.language) },
    { icon: FileText, label: 'Format', value: [book.file_format?.toUpperCase(), book.pages ? `${book.pages} pages` : null].filter(Boolean).join(' · ') || '—' },
    { icon: Calendar, label: 'Published', value: book.published_on ? new Date(book.published_on).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' }) : '—' },
    { icon: Scale, label: 'License', value: book.license_type.replace(/-/g, ' ') },
  ]

  return (
    <article className="mx-auto max-w-5xl px-4 pt-10 sm:px-6">
      <Link to="/explore" className="inline-flex items-center gap-1.5 text-sm font-medium text-link hover:underline">
        <ArrowLeft size={15} aria-hidden /> All books
      </Link>

      <div className="mt-6 grid gap-10 md:grid-cols-[18rem_1fr]">
        <div className="mx-auto w-full max-w-72 overflow-hidden rounded-2xl border border-line shadow-card md:sticky md:top-24 md:self-start">
          <div className="aspect-[3/4]">
            <BookCover book={book} />
          </div>
        </div>

        <div>
          <div className="flex flex-wrap items-center gap-2">
            {book.category && (
              <Link
                to={`/explore?category=${book.category.slug}`}
                className="rounded-full bg-primary/12 px-3 py-1 text-xs font-semibold text-link"
              >
                {book.category.name}
              </Link>
            )}
            <span
              className={`rounded-full px-3 py-1 text-xs font-semibold ${
                book.is_premium ? 'bg-secondary text-white' : 'bg-surface-2 text-ink'
              }`}
            >
              {formatPrice(book)}
            </span>
          </div>
          <h1 className="mt-3 font-display text-4xl font-semibold leading-tight text-ink">{book.title}</h1>
          {book.author && (
            <p className="mt-2 text-lg text-muted">
              by{' '}
              <Link to={`/explore?author=${book.author.id}`} className="font-medium text-ink hover:text-link">
                {book.author.display_name}
              </Link>
            </p>
          )}

          {book.file_format && (
            <Link
              to={`/read/${book.slug}`}
              className="mt-6 inline-flex items-center gap-2 rounded-full bg-primary px-7 py-3 text-base font-semibold text-white shadow-card transition-opacity hover:opacity-90"
            >
              <BookOpen size={18} aria-hidden /> Read now
            </Link>
          )}
          <BookActions bookId={book.id} />

          <dl className="mt-8 grid gap-4 rounded-2xl border border-line bg-surface p-5 shadow-card sm:grid-cols-2">
            {facts.map(({ icon: Icon, label, value }) => (
              <div key={label} className="flex items-start gap-3">
                <Icon size={18} className="mt-0.5 shrink-0 text-primary" aria-hidden />
                <div>
                  <dt className="text-xs uppercase tracking-wide text-muted">{label}</dt>
                  <dd className="font-medium capitalize text-ink">{value}</dd>
                </div>
              </div>
            ))}
          </dl>

          <h2 className="mt-8 font-display text-xl font-semibold text-ink">About this book</h2>
          <p className="mt-2 whitespace-pre-line leading-relaxed text-muted">
            {book.description || 'No description has been provided.'}
          </p>

          {book.copyright_notice && (
            <p className="mt-6 rounded-xl bg-surface-2 p-4 text-sm text-muted">{book.copyright_notice}</p>
          )}

          <Reviews bookId={book.id} />
          <ReportCopyright bookId={book.id} title={book.title} />
        </div>
      </div>
    </article>
  )
}
