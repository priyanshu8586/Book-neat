import { BookmarkCheck, BookmarkPlus, Heart } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../app/auth-context'
import { getUserBookState, recordView, setFavourite, setReadingList, type BookUserState } from '../../lib/library'
import { Alert } from '../ui/Form'

export function BookActions({ bookId }: { bookId: string }) {
  const { user } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [state, setState] = useState<BookUserState>({ favourite: false, inReadingList: false })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const userId = user?.id

  // Load this reader's saved state and log the view ("recently viewed").
  useEffect(() => {
    if (!userId) return
    let active = true
    getUserBookState(userId, bookId)
      .then((s) => active && setState(s))
      .catch(() => undefined)
    void recordView(userId, bookId).catch(() => undefined)
    return () => {
      active = false
    }
  }, [userId, bookId])

  async function change(kind: 'favourite' | 'inReadingList') {
    if (!userId) {
      navigate('/login', { state: { from: location.pathname } })
      return
    }
    if (busy) return
    setBusy(true)
    setError(null)
    const next = !state[kind]
    try {
      if (kind === 'favourite') await setFavourite(userId, bookId, next)
      else await setReadingList(userId, bookId, next)
      setState((s) => ({ ...s, [kind]: next }))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.')
    } finally {
      setBusy(false)
    }
  }

  const base =
    'inline-flex items-center gap-2 rounded-full border px-5 py-2.5 text-sm font-semibold transition-colors disabled:opacity-60'
  const idle = 'border-line bg-surface text-ink hover:bg-surface-2'
  const on = 'border-primary bg-primary/12 text-link'

  return (
    <div className="mt-6 grid gap-3">
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          aria-pressed={state.favourite}
          disabled={busy}
          onClick={() => change('favourite')}
          className={`${base} ${state.favourite ? on : idle}`}
        >
          <Heart size={17} fill={state.favourite ? 'currentColor' : 'none'} aria-hidden />
          {state.favourite ? 'Favourited' : 'Add to favourites'}
        </button>
        <button
          type="button"
          aria-pressed={state.inReadingList}
          disabled={busy}
          onClick={() => change('inReadingList')}
          className={`${base} ${state.inReadingList ? on : idle}`}
        >
          {state.inReadingList ? <BookmarkCheck size={17} aria-hidden /> : <BookmarkPlus size={17} aria-hidden />}
          {state.inReadingList ? 'In reading list' : 'Add to reading list'}
        </button>
      </div>
      {error && <Alert kind="error">{error}</Alert>}
    </div>
  )
}
