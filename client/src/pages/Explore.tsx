import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { BookGrid } from '../components/books/BookCard'
import { SearchBar } from '../components/books/SearchBar'
import { Pagination } from '../components/ui/Pagination'
import { BookGridSkeleton, EmptyState, ErrorState } from '../components/ui/States'
import { fetchCategories, fetchLanguages, languageName, listBooks } from '../lib/books'
import type { AccessFilter, SortMode } from '../lib/types'
import { useAsync } from '../lib/useAsync'

const PAGE_SIZE = 12

interface Props {
  /** Fixed access filter for the /free-books and /premium-books routes. */
  access?: AccessFilter
  title?: string
  intro?: string
}

const select =
  'rounded-full border border-line bg-surface px-4 py-2 text-sm text-ink shadow-card focus:border-primary focus:outline-none'

export default function Explore({ access, title = 'Explore books', intro }: Props) {
  const [params, setParams] = useSearchParams()
  const q = params.get('q') ?? ''
  const category = params.get('category') ?? ''
  const language = params.get('language') ?? ''
  const author = params.get('author') ?? ''
  const sort: SortMode = params.get('sort') === 'popular' ? 'popular' : 'latest'
  const page = Math.max(parseInt(params.get('page') ?? '1', 10) || 1, 1)

  // The input updates instantly; the URL (and the query) follow after a short pause: real-time search.
  const [text, setText] = useState(q)
  useEffect(() => setText(q), [q])
  useEffect(() => {
    if (text === q) return
    const t = setTimeout(() => update({ q: text, page: '' }), 350)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text])

  function update(next: Record<string, string>) {
    const p = new URLSearchParams(params)
    for (const [k, v] of Object.entries(next)) {
      if (v) p.set(k, v)
      else p.delete(k)
    }
    setParams(p, { replace: true })
  }

  const categories = useAsync(fetchCategories, 'cats')
  const languages = useAsync(fetchLanguages, 'langs')
  const key = JSON.stringify([q, category, language, author, sort, page, access])
  const result = useAsync(
    () =>
      listBooks({
        q,
        categorySlug: category || undefined,
        language: language || undefined,
        authorId: author || undefined,
        access,
        sort,
        page,
        pageSize: PAGE_SIZE,
      }),
    key,
  )

  const totalPages = Math.ceil((result.data?.total ?? 0) / PAGE_SIZE)

  return (
    <div className="mx-auto max-w-6xl px-4 pb-8 pt-12 sm:px-6">
      <h1 className="font-display text-4xl font-semibold text-ink">{title}</h1>
      {intro && <p className="mt-2 max-w-xl text-muted">{intro}</p>}

      <div className="mt-8 grid gap-4">
        <div className="max-w-2xl">
          <SearchBar value={text} onChange={setText} onSubmit={(v) => update({ q: v, page: '' })} />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="sr-only" htmlFor="f-category">
            Category
          </label>
          <select
            id="f-category"
            className={select}
            value={category}
            onChange={(e) => update({ category: e.target.value, page: '' })}
          >
            <option value="">All categories</option>
            {categories.data?.map((c) => (
              <option key={c.id} value={c.slug}>
                {c.name}
              </option>
            ))}
          </select>

          <label className="sr-only" htmlFor="f-language">
            Language
          </label>
          <select
            id="f-language"
            className={select}
            value={language}
            onChange={(e) => update({ language: e.target.value, page: '' })}
          >
            <option value="">All languages</option>
            {languages.data?.map((l) => (
              <option key={l} value={l}>
                {languageName(l)}
              </option>
            ))}
          </select>

          <label className="sr-only" htmlFor="f-sort">
            Sort by
          </label>
          <select
            id="f-sort"
            className={select}
            value={sort}
            onChange={(e) => update({ sort: e.target.value === 'popular' ? 'popular' : '', page: '' })}
          >
            <option value="latest">Latest</option>
            <option value="popular">Most popular</option>
          </select>

          {(q || category || language || author) && (
            <button
              type="button"
              onClick={() => setParams({}, { replace: true })}
              className="text-sm font-medium text-link hover:underline"
            >
              Clear filters
            </button>
          )}
        </div>
      </div>

      <div className="mt-8" aria-live="polite">
        {result.loading ? (
          <BookGridSkeleton count={PAGE_SIZE} />
        ) : result.error ? (
          <ErrorState message={result.error} />
        ) : result.data && result.data.books.length > 0 ? (
          <>
            <p className="mb-4 text-sm text-muted">
              {result.data.total} {result.data.total === 1 ? 'book' : 'books'}
            </p>
            <BookGrid books={result.data.books} />
            <Pagination page={page} totalPages={totalPages} onChange={(p) => update({ page: p > 1 ? String(p) : '' })} />
          </>
        ) : (
          <EmptyState title="No books found">
            {q ? `Nothing matched “${q}”. ` : ''}Try a different spelling, or clear the filters.
          </EmptyState>
        )}
      </div>
    </div>
  )
}
