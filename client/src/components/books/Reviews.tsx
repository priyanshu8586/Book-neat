import { Star } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../app/auth-context'
import { deleteReview, listReviews, saveReview } from '../../lib/library'
import { useAsync } from '../../lib/useAsync'
import { Alert, Button } from '../ui/Form'

function Stars({ value, size = 16 }: { value: number; size?: number }) {
  return (
    <span className="inline-flex gap-0.5" role="img" aria-label={`${value} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} size={size} className="text-amber-400" fill={n <= Math.round(value) ? 'currentColor' : 'none'} aria-hidden />
      ))}
    </span>
  )
}

export function Reviews({ bookId }: { bookId: string }) {
  const { user } = useAuth()
  const [version, setVersion] = useState(0)
  const { data: reviews, loading, error } = useAsync(() => listReviews(bookId), `${bookId}:${user?.id ?? ''}:${version}`)

  const mine = reviews?.find((r) => r.is_mine)
  const [rating, setRating] = useState(0)
  const [body, setBody] = useState('')
  const [seeded, setSeeded] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  // Pre-fill the form once with the reader's existing review.
  if (mine && !seeded) {
    setSeeded(true)
    setRating(mine.rating)
    setBody(mine.body)
  }

  const average = reviews && reviews.length ? reviews.reduce((s, r) => s + r.rating, 0) / reviews.length : 0

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (!user || busy) return
    if (rating < 1) {
      setFormError('Choose a star rating first.')
      return
    }
    setBusy(true)
    setFormError(null)
    try {
      await saveReview(user.id, bookId, rating, body)
      setVersion((v) => v + 1)
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Something went wrong.')
    } finally {
      setBusy(false)
    }
  }

  async function onDelete() {
    if (!user || busy) return
    setBusy(true)
    try {
      await deleteReview(user.id, bookId)
      setRating(0)
      setBody('')
      setSeeded(false)
      setVersion((v) => v + 1)
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Something went wrong.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="mt-12" aria-labelledby="reviews-heading">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h2 id="reviews-heading" className="font-display text-2xl font-semibold text-ink">
          Reviews
        </h2>
        {reviews && reviews.length > 0 && (
          <span className="flex items-center gap-2 text-sm text-muted">
            <Stars value={average} /> {average.toFixed(1)} · {reviews.length} {reviews.length === 1 ? 'review' : 'reviews'}
          </span>
        )}
      </div>

      <div className="mt-5 rounded-2xl border border-line bg-surface p-5 shadow-card">
        {user ? (
          <form onSubmit={onSubmit} className="grid gap-4" noValidate>
            <fieldset>
              <legend className="text-sm font-medium text-ink">{mine ? 'Your review' : 'Write a review'}</legend>
              <div className="mt-2 flex gap-1">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setRating(n)}
                    aria-label={`${n} star${n > 1 ? 's' : ''}`}
                    aria-pressed={rating === n}
                    className="rounded p-0.5"
                  >
                    <Star size={26} className="text-amber-400" fill={n <= rating ? 'currentColor' : 'none'} aria-hidden />
                  </button>
                ))}
              </div>
            </fieldset>
            <label className="grid gap-1.5 text-sm font-medium text-ink">
              Your thoughts (optional)
              <textarea
                value={body}
                onChange={(e) => setBody(e.target.value)}
                maxLength={2000}
                rows={3}
                className="rounded-xl border border-line bg-surface px-4 py-2.5 font-normal text-ink focus:border-primary focus:outline-none"
              />
            </label>
            {formError && <Alert kind="error">{formError}</Alert>}
            <div className="flex gap-3">
              <Button type="submit" loading={busy}>
                {mine ? 'Update review' : 'Post review'}
              </Button>
              {mine && (
                <Button type="button" variant="ghost" onClick={onDelete} disabled={busy}>
                  Delete
                </Button>
              )}
            </div>
          </form>
        ) : (
          <p className="text-sm text-muted">
            <Link to="/login" state={{ from: window.location.pathname }} className="font-medium text-link hover:underline">
              Log in
            </Link>{' '}
            to rate and review this book.
          </p>
        )}
      </div>

      <div className="mt-6 grid gap-4" aria-live="polite">
        {loading && !reviews ? (
          <div className="skeleton h-20 rounded-2xl" aria-hidden />
        ) : error ? (
          <p className="text-sm text-red-500">Reviews could not be loaded.</p>
        ) : reviews && reviews.length > 0 ? (
          reviews.map((r) => (
            <article key={r.id} className="rounded-2xl border border-line bg-surface p-5">
              <div className="flex items-center justify-between gap-3">
                <p className="font-medium text-ink">
                  {r.reviewer_name}
                  {r.is_mine && <span className="ml-2 text-xs text-link">(you)</span>}
                </p>
                <Stars value={r.rating} size={14} />
              </div>
              {r.body && <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-muted">{r.body}</p>}
              <p className="mt-2 text-xs text-muted">{new Date(r.created_at).toLocaleDateString()}</p>
            </article>
          ))
        ) : (
          <p className="text-sm text-muted">No reviews yet. Be the first to share what you thought.</p>
        )}
      </div>
    </section>
  )
}
