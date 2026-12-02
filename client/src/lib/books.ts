import { supabase } from './supabase'
import type { AuthorWithCount, Book, BookQuery, CategoryWithCount } from './types'

const BOOK_FIELDS =
  'id,title,slug,description,cover_path,file_format,language,pages,is_premium,price_cents,currency,view_count,is_featured,license_type,copyright_notice,created_at,published_on'
const AUTHOR_EMBED = 'author:authors(id,display_name,verified)'
/** Everything a book card needs, including the author and category. Reused by the dashboard queries. */
export const BOOK_SELECT = `${BOOK_FIELDS},${AUTHOR_EMBED},category:categories(id,name,slug)`

/** Strip characters that have meaning inside a PostgREST filter string. */
function cleanTerm(term: string): string {
  return term.replace(/[%,()\\*:"']/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80)
}

export function coverUrl(path: string | null): string | null {
  if (!path) return null
  return supabase.storage.from('covers').getPublicUrl(path).data.publicUrl
}

export function formatPrice(book: Pick<Book, 'is_premium' | 'price_cents' | 'currency'>): string {
  if (!book.is_premium) return 'Free'
  if (book.price_cents <= 0) return 'Premium'
  return new Intl.NumberFormat(undefined, { style: 'currency', currency: book.currency.toUpperCase() }).format(
    book.price_cents / 100,
  )
}

export async function listBooks(opts: BookQuery = {}): Promise<{ books: Book[]; total: number }> {
  const pageSize = Math.min(opts.pageSize ?? 12, 48)
  const page = Math.max(opts.page ?? 1, 1)
  const categoryEmbed = opts.categorySlug ? 'category:categories!inner(id,name,slug)' : 'category:categories(id,name,slug)'

  let query = supabase
    .from('books')
    .select(`${BOOK_FIELDS},${AUTHOR_EMBED},${categoryEmbed}`, { count: 'exact' })
    .eq('status', 'published')

  if (opts.categorySlug) query = query.eq('category.slug', opts.categorySlug)
  if (opts.language) query = query.eq('language', opts.language)
  if (opts.access === 'free') query = query.eq('is_premium', false)
  if (opts.access === 'premium') query = query.eq('is_premium', true)
  if (opts.authorId) query = query.eq('author_id', opts.authorId)
  if (opts.featuredOnly) query = query.eq('is_featured', true)

  const term = cleanTerm(opts.q ?? '')
  if (term) {
    const { data: matchedAuthors } = await supabase
      .from('authors')
      .select('id')
      .ilike('display_name', `%${term}%`)
      .limit(50)
    const authorIds = (matchedAuthors ?? []).map((a) => a.id as string)
    query = authorIds.length
      ? query.or(`title.ilike.%${term}%,author_id.in.(${authorIds.join(',')})`)
      : query.ilike('title', `%${term}%`)
  }

  query = opts.sort === 'popular'
    ? query.order('view_count', { ascending: false }).order('created_at', { ascending: false })
    : query.order('created_at', { ascending: false })

  const from = (page - 1) * pageSize
  const { data, error, count } = await query.range(from, from + pageSize - 1)
  if (error) throw new Error(error.message)
  return { books: (data ?? []) as unknown as Book[], total: count ?? 0 }
}

export async function getBookBySlug(slug: string): Promise<Book | null> {
  const { data, error } = await supabase
    .from('books')
    .select(`${BOOK_FIELDS},${AUTHOR_EMBED},category:categories(id,name,slug)`)
    .eq('slug', slug)
    .eq('status', 'published')
    .maybeSingle()
  if (error) throw new Error(error.message)
  return (data as unknown as Book) ?? null
}

export async function fetchCategories(): Promise<CategoryWithCount[]> {
  const { data, error } = await supabase
    .from('categories')
    .select('id,name,slug,description,books(count)')
    .eq('books.status', 'published')
    .order('name')
  if (error) throw new Error(error.message)
  return (data ?? []).map((row) => {
    const r = row as unknown as CategoryWithCount & { books: { count: number }[] }
    return { id: r.id, name: r.name, slug: r.slug, description: r.description, count: r.books?.[0]?.count ?? 0 }
  })
}

export async function fetchAuthors(limit = 48, verifiedOnly = false): Promise<AuthorWithCount[]> {
  let query = supabase
    .from('authors')
    .select('id,display_name,bio,photo_url,verified,books(count)')
    .eq('books.status', 'published')
    .order('verified', { ascending: false })
    .order('display_name')
    .limit(limit)
  if (verifiedOnly) query = query.eq('verified', true)
  const { data, error } = await query
  if (error) throw new Error(error.message)
  return (data ?? []).map((row) => {
    const r = row as unknown as AuthorWithCount & { books: { count: number }[] }
    return {
      id: r.id,
      display_name: r.display_name,
      bio: r.bio,
      photo_url: r.photo_url,
      verified: r.verified,
      count: r.books?.[0]?.count ?? 0,
    }
  })
}

export async function fetchLanguages(): Promise<string[]> {
  const { data, error } = await supabase.from('books').select('language').eq('status', 'published').limit(1000)
  if (error) throw new Error(error.message)
  return [...new Set((data ?? []).map((r) => r.language as string))].sort()
}

export async function suggestBooks(q: string) {
  const term = cleanTerm(q)
  if (term.length < 2) return []
  const { data, error } = await supabase.rpc('suggest_books', { q: term })
  if (error) throw new Error(error.message)
  return (data ?? []) as { id: string; title: string; slug: string; author_name: string }[]
}

const LANGUAGE_NAMES = new Intl.DisplayNames(undefined, { type: 'language' })
export function languageName(code: string): string {
  try {
    return LANGUAGE_NAMES.of(code) ?? code
  } catch {
    return code
  }
}
