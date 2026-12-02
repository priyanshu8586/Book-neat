import { supabase } from './supabase'

export interface BookUserState {
  favourite: boolean
  inReadingList: boolean
}

export interface Review {
  id: string
  rating: number
  body: string
  created_at: string
  reviewer_name: string
  is_mine: boolean
}

/** Postgres errors raised by our triggers (e.g. free-plan library limit) carry a readable message. */
function readable(error: { message: string; code?: string }, fallback: string): string {
  return error.code === 'P0001' ? error.message : fallback
}

export async function getUserBookState(userId: string, bookId: string): Promise<BookUserState> {
  // limit(1) + array instead of maybeSingle(): "not saved yet" is normal and should not be a failed request
  const [fav, list] = await Promise.all([
    supabase.from('favourites').select('book_id').eq('user_id', userId).eq('book_id', bookId).limit(1),
    supabase.from('reading_lists').select('book_id').eq('user_id', userId).eq('book_id', bookId).limit(1),
  ])
  if (fav.error) throw new Error(fav.error.message)
  if (list.error) throw new Error(list.error.message)
  return { favourite: (fav.data?.length ?? 0) > 0, inReadingList: (list.data?.length ?? 0) > 0 }
}

async function toggle(table: 'favourites' | 'reading_lists', userId: string, bookId: string, on: boolean) {
  const { error } = on
    ? await supabase.from(table).insert({ user_id: userId, book_id: bookId })
    : await supabase.from(table).delete().eq('user_id', userId).eq('book_id', bookId)
  if (error) throw new Error(readable(error, 'Could not update your library. Please try again.'))
}

export const setFavourite = (userId: string, bookId: string, on: boolean) => toggle('favourites', userId, bookId, on)
export const setReadingList = (userId: string, bookId: string, on: boolean) =>
  toggle('reading_lists', userId, bookId, on)

/** Powers "recently viewed". Best-effort: a failure here should never disturb the page. */
export async function recordView(userId: string, bookId: string): Promise<void> {
  await supabase
    .from('book_views')
    .upsert({ user_id: userId, book_id: bookId, viewed_at: new Date().toISOString() }, { onConflict: 'user_id,book_id' })
}

export async function listReviews(bookId: string): Promise<Review[]> {
  const { data, error } = await supabase.rpc('book_review_list', { p_book_id: bookId })
  if (error) throw new Error(error.message)
  return (data ?? []) as Review[]
}

export async function saveReview(userId: string, bookId: string, rating: number, body: string): Promise<void> {
  const { error } = await supabase
    .from('book_reviews')
    .upsert({ book_id: bookId, user_id: userId, rating, body: body.trim() }, { onConflict: 'book_id,user_id' })
  if (error) throw new Error(readable(error, 'Could not save your review. Please try again.'))
}

export async function deleteReview(userId: string, bookId: string): Promise<void> {
  const { error } = await supabase.from('book_reviews').delete().eq('user_id', userId).eq('book_id', bookId)
  if (error) throw new Error('Could not delete your review. Please try again.')
}
