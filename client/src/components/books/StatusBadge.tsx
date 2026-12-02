import type { BookStatus } from '../../lib/authoring'

const STYLES: Record<BookStatus, { label: string; cls: string }> = {
  draft: { label: 'Draft', cls: 'bg-surface-2 text-ink' },
  pending: { label: 'Awaiting review', cls: 'bg-amber-500/15 text-amber-700 dark:text-amber-300' },
  published: { label: 'Published', cls: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' },
  rejected: { label: 'Needs changes', cls: 'bg-red-500/15 text-red-600 dark:text-red-300' },
  archived: { label: 'Archived', cls: 'bg-surface-2 text-muted' },
}

export function StatusBadge({ status }: { status: BookStatus }) {
  const s = STYLES[status]
  return <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${s.cls}`}>{s.label}</span>
}
