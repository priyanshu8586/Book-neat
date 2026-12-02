import { supabase } from './supabase'

export interface Bookmark {
  id: string
  /** PDF: page number as text. EPUB: a CFI string. */
  location: string
  label: string
  createdAt: string
}

export interface ReadingState {
  location: string
  percent: number
  bookmarks: Bookmark[]
  finished: boolean
}

export const EMPTY_STATE: ReadingState = { location: '', percent: 0, bookmarks: [], finished: false }

function cleanBookmarks(value: unknown): Bookmark[] {
  if (!Array.isArray(value)) return []
  return value
    .filter((b): b is Bookmark => Boolean(b) && typeof b.id === 'string' && typeof b.location === 'string')
    .slice(0, 200)
}

/** Reads this user's saved place for a book. RLS guarantees they can only ever read their own row. */
export async function loadProgress(userId: string, bookId: string): Promise<ReadingState> {
  // limit(1) + array instead of maybeSingle(): "no saved place yet" is normal and should not be a failed request
  const { data: rows, error } = await supabase
    .from('reading_progress')
    .select('location,percent,bookmarks,finished')
    .eq('user_id', userId)
    .eq('book_id', bookId)
    .limit(1)
  const data = rows?.[0]
  if (error || !data) return EMPTY_STATE
  return {
    location: String(data.location ?? ''),
    percent: Number(data.percent ?? 0),
    bookmarks: cleanBookmarks(data.bookmarks),
    finished: Boolean(data.finished),
  }
}

export async function saveProgress(userId: string, bookId: string, state: ReadingState): Promise<void> {
  const { error } = await supabase.from('reading_progress').upsert(
    {
      user_id: userId,
      book_id: bookId,
      location: state.location.slice(0, 500),
      percent: Math.min(100, Math.max(0, Math.round(state.percent * 100) / 100)),
      bookmarks: state.bookmarks.slice(0, 200),
      finished: state.finished,
      last_read_at: new Date().toISOString(),
    },
    { onConflict: 'user_id,book_id' },
  )
  if (error) throw new Error(error.message)
}

export function newBookmark(location: string, label: string): Bookmark {
  return { id: crypto.randomUUID(), location, label, createdAt: new Date().toISOString() }
}
