const VALUES = [
  {
    title: 'Permission first',
    body: 'Every book on BookNest is shared with the permission of its author or publisher. Authors confirm their rights when they submit, and an administrator reviews each book before it goes live.',
  },
  {
    title: 'Made for reading',
    body: 'Open PDF and EPUB files right in your browser, pick up where you left off on any device, and keep bookmarks for the pages you love.',
  },
  {
    title: 'Fair to writers',
    body: 'Authors choose whether their work is free or premium, and can see exactly where each submission stands.',
  },
]

export default function About() {
  return (
    <div className="mx-auto max-w-4xl px-4 pt-12 sm:px-6">
      <p className="text-sm font-semibold uppercase tracking-widest text-link">About BookNest</p>
      <h1 className="mt-3 font-display text-4xl font-semibold leading-tight text-ink sm:text-5xl">
        A digital home for readers and book lovers.
      </h1>
      <p className="mt-5 max-w-2xl text-lg leading-relaxed text-muted">
        BookNest is a place to discover, read and publish e-books, built around the idea that good reading
        tools and respect for authors belong together.
      </p>
      <div className="mt-12 grid gap-5 md:grid-cols-3">
        {VALUES.map((v) => (
          <section key={v.title} className="rounded-2xl border border-line bg-surface p-6 shadow-card">
            <h2 className="font-display text-xl font-semibold text-ink">{v.title}</h2>
            <p className="mt-2 text-sm leading-relaxed text-muted">{v.body}</p>
          </section>
        ))}
      </div>
    </div>
  )
}
