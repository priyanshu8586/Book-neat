import { ArrowLeft, Bookmark as BookmarkIcon, List, Maximize2, Minimize2, X } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import type { Bookmark } from '../../lib/progress'

interface Props {
  title: string
  backTo: string
  /** Format-specific controls (page buttons, zoom, font size). */
  controls: ReactNode
  bookmarks: Bookmark[]
  currentBookmarked: boolean
  onToggleBookmark: () => void
  onOpenBookmark: (b: Bookmark) => void
  onRemoveBookmark: (id: string) => void
  percent: number
  /** Shown beside the progress bar, e.g. "Page 4 of 120". */
  statusText: string
  children: ReactNode
}

const iconBtn =
  'grid h-9 w-9 place-items-center rounded-full text-ink transition-colors hover:bg-surface-2 disabled:opacity-40'

export function ReaderChrome(props: Props) {
  const { title, backTo, controls, bookmarks, currentBookmarked, onToggleBookmark, onOpenBookmark, onRemoveBookmark, percent, statusText, children } = props
  const rootRef = useRef<HTMLDivElement>(null)
  const [fullscreen, setFullscreen] = useState(false)
  const [panel, setPanel] = useState(false)

  useEffect(() => {
    const sync = () => setFullscreen(document.fullscreenElement === rootRef.current)
    document.addEventListener('fullscreenchange', sync)
    return () => document.removeEventListener('fullscreenchange', sync)
  }, [])

  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await rootRef.current?.requestFullscreen()
    } catch {
      /* some browsers (e.g. iPhone Safari) do not allow it; the reader still works */
    }
  }

  return (
    <div
      ref={rootRef}
      className="relative mx-auto flex h-[calc(100dvh-7.5rem)] min-h-[28rem] max-w-5xl flex-col overflow-hidden rounded-3xl border border-line bg-surface shadow-card [&:fullscreen]:h-dvh [&:fullscreen]:max-w-none [&:fullscreen]:rounded-none"
    >
      <header className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-line px-3 py-2">
        <Link to={backTo} className={iconBtn} aria-label="Back to book details">
          <ArrowLeft size={18} />
        </Link>
        <h1 className="min-w-0 flex-1 truncate font-display text-base font-semibold text-ink">{title}</h1>
        <div className="flex items-center gap-1">
          {controls}
          <span className="mx-1 hidden h-5 w-px bg-line sm:block" aria-hidden />
          <button
            type="button"
            onClick={onToggleBookmark}
            className={iconBtn}
            aria-pressed={currentBookmarked}
            aria-label={currentBookmarked ? 'Remove bookmark from this page' : 'Bookmark this page'}
          >
            <BookmarkIcon size={18} className={currentBookmarked ? 'text-primary' : ''} fill={currentBookmarked ? 'currentColor' : 'none'} />
          </button>
          <button type="button" onClick={() => setPanel((p) => !p)} className={iconBtn} aria-expanded={panel} aria-label="Show bookmarks">
            <List size={18} />
          </button>
          <button type="button" onClick={toggleFullscreen} className={iconBtn} aria-label={fullscreen ? 'Exit full screen' : 'Full screen'}>
            {fullscreen ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
          </button>
        </div>
      </header>

      <div className="relative min-h-0 flex-1">
        {children}

        {panel && (
          <aside
            aria-label="Bookmarks"
            className="rise absolute inset-y-0 right-0 z-10 flex w-72 max-w-full flex-col border-l border-line bg-surface shadow-card"
          >
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <h2 className="font-display text-base font-semibold text-ink">Bookmarks</h2>
              <button type="button" onClick={() => setPanel(false)} className={iconBtn} aria-label="Close bookmarks">
                <X size={16} />
              </button>
            </div>
            {bookmarks.length === 0 ? (
              <p className="p-4 text-sm text-muted">No bookmarks yet. Use the bookmark button to save a page.</p>
            ) : (
              <ul className="min-h-0 flex-1 overflow-y-auto p-2">
                {bookmarks.map((b) => (
                  <li key={b.id} className="flex items-center gap-1 rounded-xl hover:bg-surface-2">
                    <button
                      type="button"
                      onClick={() => {
                        onOpenBookmark(b)
                        setPanel(false)
                      }}
                      className="min-w-0 flex-1 px-3 py-2 text-left"
                    >
                      <span className="block truncate text-sm font-medium text-ink">{b.label}</span>
                      <span className="block text-xs text-muted">{new Date(b.createdAt).toLocaleDateString()}</span>
                    </button>
                    <button type="button" onClick={() => onRemoveBookmark(b.id)} className={iconBtn} aria-label={`Remove bookmark ${b.label}`}>
                      <X size={15} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </aside>
        )}
      </div>

      <footer className="flex items-center gap-3 border-t border-line px-4 py-2 text-xs text-muted">
        <div
          className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-2"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(percent)}
          aria-label="Reading progress"
        >
          <div className="h-full rounded-full bg-primary transition-[width] duration-300" style={{ width: `${Math.min(100, percent)}%` }} />
        </div>
        <span className="shrink-0 tabular-nums">{statusText}</span>
      </footer>
    </div>
  )
}

export const readerIconButton = iconBtn
