import { useState, type ReactNode } from 'react'
import { Pagination } from '../ui/Pagination'
import { Alert } from '../ui/Form'
import { EmptyState, ErrorState } from '../ui/States'
import { adminGet, type Paged } from '../../lib/admin'
import { useAsync } from '../../lib/useAsync'

export const PAGE_SIZE = 15

export function PageTitle({ title, intro, action }: { title: string; intro?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="font-display text-3xl font-semibold text-ink sm:text-4xl">{title}</h1>
        {intro && <p className="mt-1 text-muted">{intro}</p>}
      </div>
      {action}
    </div>
  )
}

/** Loads a paged admin list; `reload()` refetches after a change. */
export function useAdminList<T>(path: string, filters: Record<string, string | undefined> = {}) {
  const [page, setPage] = useState(1)
  const [version, setVersion] = useState(0)
  const key = `${path}|${page}|${version}|${JSON.stringify(filters)}`
  const state = useAsync(() => adminGet<Paged<T>>(path, { ...filters, page, pageSize: PAGE_SIZE }), key)
  return {
    ...state,
    page,
    setPage,
    reload: () => setVersion((v) => v + 1),
    totalPages: Math.max(1, Math.ceil((state.data?.total ?? 0) / PAGE_SIZE)),
  }
}

export function ListBody<T>({
  list,
  empty,
  children,
}: {
  list: ReturnType<typeof useAdminList<T>>
  empty: string
  children: (items: T[]) => ReactNode
}) {
  if (list.loading && !list.data) return <div className="skeleton mt-6 h-40 rounded-2xl" aria-hidden />
  if (list.error) return <div className="mt-6"><ErrorState message={list.error} /></div>
  if (!list.data || list.data.items.length === 0) return <div className="mt-6"><EmptyState title={empty} /></div>
  return (
    <>
      <div className="mt-6 grid gap-3">{children(list.data.items)}</div>
      <Pagination page={list.page} totalPages={list.totalPages} onChange={list.setPage} />
    </>
  )
}

export const Row = ({ children }: { children: ReactNode }) => (
  <div className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-2xl border border-line bg-surface p-4 shadow-card">{children}</div>
)

export const smallBtn =
  'rounded-full border border-line px-3.5 py-1.5 text-sm font-semibold text-ink hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-50'

export function Notice({ error, ok }: { error: string | null; ok: string | null }) {
  return (
    <div aria-live="polite" className="mt-4 grid gap-2">
      {error && <Alert kind="error">{error}</Alert>}
      {ok && <Alert kind="success">{ok}</Alert>}
    </div>
  )
}

export const selectCls = 'rounded-xl border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-primary focus:outline-none'

/** Runs one admin mutation at a time, tracking busy / error / success for the notice banner. */
export function useAction() {
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [ok, setOk] = useState<string | null>(null)
  async function run(id: string, fn: () => Promise<unknown>, success: string, after?: () => void) {
    setBusy(id)
    setError(null)
    setOk(null)
    try {
      await fn()
      setOk(success)
      after?.()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.')
    } finally {
      setBusy(null)
    }
  }
  return { busy, error, ok, run }
}
