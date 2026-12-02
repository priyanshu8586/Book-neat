import { api } from './api'
import { supabase } from './supabase'

export type BookStatus = 'draft' | 'pending' | 'published' | 'rejected' | 'archived'

export interface AuthorProfile {
  id: string
  display_name: string
  bio: string | null
  verified: boolean
}

export interface MyBookRow {
  id: string
  title: string
  slug: string
  status: BookStatus
  is_premium: boolean
  cover_path: string | null
  file_path: string | null
  file_format: 'pdf' | 'epub' | null
  updated_at: string
  /** Reviewer's note from the latest rejection, if any. */
  rejection_note?: string | null
}

export interface BookInput {
  title: string
  description: string
  category_id: string | null
  language: string
  published_on: string | null
  pages: number | null
  is_premium: boolean
  price_cents: number
  license_type: string
  copyright_notice: string
}

export interface BookRecord extends BookInput {
  id: string
  slug: string
  status: BookStatus
  cover_path: string | null
  file_path: string | null
  file_format: 'pdf' | 'epub' | null
  author_id: string
}

export const LICENSES: { value: string; label: string }[] = [
  { value: 'all-rights-reserved', label: 'All rights reserved (I am the rights holder)' },
  { value: 'publisher-permission', label: 'I have the publisher or rights holder\'s permission' },
  { value: 'cc-by', label: 'Creative Commons BY' },
  { value: 'cc-by-sa', label: 'Creative Commons BY-SA' },
  { value: 'cc-by-nc', label: 'Creative Commons BY-NC' },
  { value: 'public-domain', label: 'Public domain' },
]

export const COVER_MAX_BYTES = 2 * 1024 * 1024
export const BOOK_MAX_BYTES = 50 * 1024 * 1024

export function slugify(title: string): string {
  const base = title
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/g, '')
  const suffix = Math.random().toString(36).slice(2, 8)
  return `${base || 'book'}-${suffix}`
}

const BOOK_COLUMNS =
  'id,slug,status,title,description,category_id,language,published_on,pages,is_premium,price_cents,license_type,copyright_notice,cover_path,file_path,file_format,author_id'

// ---------------------------------------------------------------- author profile
export async function getMyAuthor(userId: string): Promise<AuthorProfile | null> {
  const { data, error } = await supabase
    .from('authors')
    .select('id,display_name,bio,verified')
    .eq('user_id', userId)
    .limit(1)
  if (error) throw new Error(error.message)
  return (data?.[0] as AuthorProfile | undefined) ?? null
}

export async function saveAuthor(userId: string, existingId: string | null, input: { display_name: string; bio: string }) {
  const row = { display_name: input.display_name.trim(), bio: input.bio.trim() || null }
  const { error } = existingId
    ? await supabase.from('authors').update(row).eq('id', existingId)
    : await supabase.from('authors').insert({ ...row, user_id: userId })
  if (error) throw new Error('Could not save your author profile. Please try again.')
}

// --------------------------------------------------------------------- my books
export async function fetchMyBooks(authorId: string): Promise<MyBookRow[]> {
  const { data, error } = await supabase
    .from('books')
    .select('id,title,slug,status,is_premium,cover_path,file_path,file_format,updated_at')
    .eq('author_id', authorId)
    .order('updated_at', { ascending: false })
  if (error) throw new Error(error.message)
  const books = (data ?? []) as MyBookRow[]

  const rejectedIds = books.filter((b) => b.status === 'rejected').map((b) => b.id)
  if (rejectedIds.length > 0) {
    const { data: notes } = await supabase
      .from('book_submissions')
      .select('book_id,review_note,reviewed_at')
      .in('book_id', rejectedIds)
      .eq('status', 'rejected')
      .order('reviewed_at', { ascending: false })
    for (const b of books) {
      b.rejection_note = notes?.find((n) => n.book_id === b.id)?.review_note ?? null
    }
  }
  return books
}

export async function getMyBook(bookId: string): Promise<BookRecord | null> {
  const { data, error } = await supabase.from('books').select(BOOK_COLUMNS).eq('id', bookId).limit(1)
  if (error) throw new Error(error.message)
  return (data?.[0] as BookRecord | undefined) ?? null
}

export async function createBook(authorId: string, input: BookInput): Promise<string> {
  const { data, error } = await supabase
    .from('books')
    .insert({ ...input, author_id: authorId, slug: slugify(input.title), status: 'draft' })
    .select('id')
    .single()
  if (error || !data) throw new Error('Could not save the book. Please try again.')
  return data.id as string
}

export async function updateBook(bookId: string, input: BookInput): Promise<void> {
  const { error } = await supabase.from('books').update(input).eq('id', bookId)
  if (error) throw new Error('Could not save your changes. Please try again.')
}

export async function deleteBook(book: Pick<BookRecord | MyBookRow, 'id' | 'cover_path'> & { file_path?: string | null }): Promise<void> {
  // Storage policies let owners delete their own files; failures here are not fatal.
  if (book.cover_path) await supabase.storage.from('covers').remove([book.cover_path])
  if (book.file_path) await supabase.storage.from('book-files').remove([book.file_path])
  const { error } = await supabase.from('books').delete().eq('id', book.id)
  if (error) throw new Error('Could not delete this book. Only drafts and rejected books can be deleted.')
}

// ---------------------------------------------------------- uploads and submit
export async function uploadCover(bookId: string, file: File): Promise<string> {
  const form = new FormData()
  form.append('file', file)
  const res = await api<{ path: string }>(`/books/${bookId}/cover`, { auth: true, form })
  return res.path
}

export async function uploadBookFile(bookId: string, file: File): Promise<'pdf' | 'epub'> {
  const form = new FormData()
  form.append('file', file)
  const res = await api<{ format: 'pdf' | 'epub' }>(`/books/${bookId}/file`, { auth: true, form })
  return res.format
}

export async function submitBook(bookId: string): Promise<void> {
  await api('/submissions', { auth: true, json: { bookId, rightsConfirmed: true } })
}

export async function fetchAllCategories(): Promise<{ id: string; name: string }[]> {
  const { data, error } = await supabase.from('categories').select('id,name').order('name')
  if (error) throw new Error(error.message)
  return (data ?? []) as { id: string; name: string }[]
}
