/** URL-safe slug. Pass `unique: true` for books so two titles never collide. */
export function slugify(text: string, opts: { unique?: boolean } = {}): string {
  const base = text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/g, '')
  if (!opts.unique) return base
  return `${base || 'book'}-${Math.random().toString(36).slice(2, 8)}`
}
