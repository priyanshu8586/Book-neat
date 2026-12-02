import { BOOK_SELECT } from './books'
import { supabase } from './supabase'
import type { Book } from './types'

export interface Stats {
  booksRead: number
  inProgress: number
  saved: number
  uploaded: number
}

export interface ShelfItem {
  book: Book
  /** When it was saved / last read / last viewed. */
  at: string
  percent?: number
  finished?: boolean
}

export type ShelfKind = 'library' | 'favourites' | 'history' | 'continue' | 'viewed'

const HEAD = { count: 'exact', head: true } as const

export async function fetchStats(userId: string): Promise<Stats> {
  const [read, progress, favs, list, uploaded] = await Promise.all([
    supabase.from('reading_progress').select('book_id', HEAD).eq('user_id', userId).eq('finished', true),
    supabase.from('reading_progress').select('book_id', HEAD).eq('user_id', userId).eq('finished', false),
    supabase.from('favourites').select('book_id', HEAD).eq('user_id', userId),
    supabase.from('reading_lists').select('book_id', HEAD).eq('user_id', userId),
    // RLS lets authors see their own books, so this counts drafts and pending ones too.
    supabase.from('books').select('id,authors!inner(user_id)', HEAD).eq('authors.user_id', userId),
  ])
  const failed = [read, progress, favs, list, uploaded].find((r) => r.error)
  if (failed?.error) throw new Error(failed.error.message)
  return {
    booksRead: read.count ?? 0,
    inProgress: progress.count ?? 0,
    saved: (favs.count ?? 0) + (list.count ?? 0),
    uploaded: uploaded.count ?? 0,
  }
}

type Row = { book: Book | null; created_at?: string; last_read_at?: string; viewed_at?: string; percent?: number; finished?: boolean }

export async function fetchShelf(kind: ShelfKind, userId: string, limit = 100): Promise<ShelfItem[]> {
  let rows: Row[]
  if (kind === 'favourites' || kind === 'library') {
    const table = kind === 'favourites' ? 'favourites' : 'reading_lists'
    const { data, error } = await supabase
      .from(table)
      .select(`created_at,book:books(${BOOK_SELECT})`)
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(limit)
    if (error) throw new Error(error.message)
    rows = (data ?? []) as unknown as Row[]
  } else if (kind === 'viewed') {
    const { data, error } = await supabase
      .from('book_views')
      .select(`viewed_at,book:books(${BOOK_SELECT})`)
      .eq('user_id', userId)
      .order('viewed_at', { ascending: false })
      .limit(limit)
    if (error) throw new Error(error.message)
    rows = (data ?? []) as unknown as Row[]
  } else {
    let q = supabase
      .from('reading_progress')
      .select(`last_read_at,percent,finished,book:books(${BOOK_SELECT})`)
      .eq('user_id', userId)
      .order('last_read_at', { ascending: false })
      .limit(limit)
    if (kind === 'continue') q = q.eq('finished', false).gt('percent', 0)
    const { data, error } = await q
    if (error) throw new Error(error.message)
    rows = (data ?? []) as unknown as Row[]
  }

  // A saved book that was later unpublished comes back as null (RLS hides it), so it is skipped.
  return rows
    .filter((r): r is Row & { book: Book } => Boolean(r.book))
    .map((r) => ({
      book: r.book,
      at: r.created_at ?? r.last_read_at ?? r.viewed_at ?? '',
      percent: r.percent === undefined ? undefined : Number(r.percent),
      finished: r.finished,
    }))
}
