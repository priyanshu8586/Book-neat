import { ArrowRight } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { BookGrid } from '../components/books/BookCard'
import { SearchBar } from '../components/books/SearchBar'
import { NewsletterSection } from '../components/NewsletterSection'
import { BookGridSkeleton, ErrorState } from '../components/ui/States'
import { fetchAuthors, fetchCategories, listBooks } from '../lib/books'
import { useAsync } from '../lib/useAsync'

const SPINE_COLORS = ['#6c63ff', '#8b5cf6', '#4f46e5', '#7c3aed', '#6366f1', '#a78bfa']

function Section({ title, to, children }: { title: string; to?: string; children: ReactNode }) {
  return (
    <section className="mx-auto mt-20 max-w-6xl px-4 sm:px-6">
      <div className="mb-6 flex items-end justify-between gap-4">
        <h2 className="font-display text-2xl font-semibold text-ink sm:text-3xl">{title}</h2>
        {to && (
          <Link to={to} className="flex items-center gap-1 text-sm font-medium text-link hover:underline">
            See all <ArrowRight size={15} aria-hidden />
          </Link>
        )}
      </div>
      {children}
    </section>
  )
}

export default function Home() {
  const [query, setQuery] = useState('')
  const featured = useAsync(() => listBooks({ featuredOnly: true, pageSize: 4 }), 'featured')
  const trending = useAsync(() => listBooks({ sort: 'popular', pageSize: 8 }), 'trending')
  const recent = useAsync(() => listBooks({ sort: 'latest', pageSize: 8 }), 'recent')
  const categories = useAsync(fetchCategories, 'categories')
  const authors = useAsync(() => fetchAuthors(6, true), 'authors')

  return (
    <>
      {/* Asymmetric split hero: copy on the left, a shelf of category spines on the right. */}
      <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 pb-4 pt-14 sm:px-6 md:grid-cols-[1.15fr_1fr] md:pt-20">
        <div className="rise">
          <p className="text-sm font-semibold uppercase tracking-widest text-link">A digital home for readers</p>
          <h1 className="mt-4 font-display text-4xl font-semibold leading-[1.08] text-ink sm:text-6xl">
            Find your next <span className="italic text-primary">favourite</span> book.
          </h1>
          <p className="mt-5 max-w-lg text-lg leading-relaxed text-muted">
            Read free and premium e-books right in your browser. Every title is shared with the permission of its
            author or publisher.
          </p>
          <div className="mt-8 max-w-xl">
            <SearchBar value={query} onChange={setQuery} large />
          </div>
        </div>

        <div className="rise" style={{ animationDelay: '0.12s' }} aria-label="Browse by category">
          {categories.loading ? (
            <div className="skeleton h-72 rounded-3xl" aria-hidden />
          ) : categories.data && categories.data.length > 0 ? (
            <div className="rounded-3xl border border-line bg-surface p-5 shadow-card">
              <p className="mb-3 text-xs font-semibold uppercase tracking-widest text-muted">The shelf</p>
              <div className="flex h-60 items-end gap-2 border-b-4 border-line pb-0">
                {categories.data.slice(0, 8).map((c, i) => (
                  <Link
                    key={c.id}
                    to={`/explore?category=${c.slug}`}
                    title={`${c.name} (${c.count})`}
                    className="group relative flex flex-1 items-end justify-center rounded-t-md pb-3 text-white transition-transform duration-300 hover:-translate-y-2"
                    style={{ background: SPINE_COLORS[i % SPINE_COLORS.length], height: `${58 + ((i * 17) % 42)}%` }}
                  >
                    <span className="[writing-mode:vertical-rl] rotate-180 text-xs font-semibold tracking-wide">
                      {c.name}
                    </span>
                  </Link>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      </section>

      {featured.data && featured.data.books.length > 0 && (
        <Section title="Featured books" to="/explore">
          <BookGrid books={featured.data.books} />
        </Section>
      )}

      <Section title="Trending now" to="/explore?sort=popular">
        {trending.loading ? (
          <BookGridSkeleton />
        ) : trending.error ? (
          <ErrorState message={trending.error} />
        ) : trending.data && trending.data.books.length > 0 ? (
          <BookGrid books={trending.data.books} />
        ) : (
          <p className="text-muted">No books published yet. Check back soon.</p>
        )}
      </Section>

      <Section title="Recently added" to="/explore">
        {recent.loading ? (
          <BookGridSkeleton />
        ) : recent.error ? (
          <ErrorState message={recent.error} />
        ) : recent.data && recent.data.books.length > 0 ? (
          <BookGrid books={recent.data.books} />
        ) : (
          <p className="text-muted">Nothing new yet.</p>
        )}
      </Section>

      {categories.data && categories.data.length > 0 && (
        <Section title="Popular categories" to="/categories">
          <div className="flex flex-wrap gap-3">
            {categories.data.map((c) => (
              <Link
                key={c.id}
                to={`/explore?category=${c.slug}`}
                className="rounded-full border border-line bg-surface px-5 py-2.5 text-sm font-medium text-ink shadow-card transition-colors hover:border-primary hover:text-link"
              >
                {c.name} <span className="text-muted">· {c.count}</span>
              </Link>
            ))}
          </div>
        </Section>
      )}

      {authors.data && authors.data.length > 0 && (
        <Section title="Featured authors" to="/authors">
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {authors.data.map((a) => (
              <li key={a.id}>
                <Link
                  to={`/explore?author=${a.id}`}
                  className="flex items-center gap-4 rounded-2xl border border-line bg-surface p-4 shadow-card transition-transform hover:-translate-y-0.5"
                >
                  <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-primary/15 font-display text-lg font-semibold text-link">
                    {a.display_name.charAt(0).toUpperCase()}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate font-semibold text-ink">{a.display_name}</span>
                    <span className="text-sm text-muted">
                      {a.count} {a.count === 1 ? 'book' : 'books'}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <NewsletterSection />
    </>
  )
}
