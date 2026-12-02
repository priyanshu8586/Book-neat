import ePub from 'epubjs'
import type { Book as EpubBook, Rendition } from 'epubjs'
import { ChevronLeft, ChevronRight, Minus, Plus } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTheme } from '../../app/ThemeProvider'
import { newBookmark } from '../../lib/progress'
import { Alert } from '../ui/Form'
import { ReaderChrome, readerIconButton } from './ReaderChrome'
import type { ReaderProps } from './types'

const MIN_FONT = 80
const MAX_FONT = 220
const FONT_STEP = 10

export default function EpubReader({ title, backTo, url, initialLocation, bookmarks, onBookmarksChange, onProgress }: ReaderProps) {
  const { theme } = useTheme()
  const hostRef = useRef<HTMLDivElement>(null)
  const bookRef = useRef<EpubBook | null>(null)
  const renditionRef = useRef<Rendition | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [ready, setReady] = useState(false)
  const [font, setFont] = useState(100)
  const [cfi, setCfi] = useState(initialLocation)
  const [percent, setPercent] = useState(0)
  const [chapter, setChapter] = useState('')
  const onProgressRef = useRef(onProgress)
  onProgressRef.current = onProgress

  // Open the book. The file is downloaded as bytes first: a signed URL has no ".epub" suffix to sniff.
  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    let cancelled = false
    let book: EpubBook | null = null

    ;(async () => {
      try {
        const res = await fetch(url)
        if (!res.ok) throw new Error('download failed')
        const bytes = await res.arrayBuffer()
        if (cancelled) return
        book = ePub(bytes)
        bookRef.current = book
        // Scripts inside books never run: the content frame is sandboxed without script permission.
        const rendition = book.renderTo(host, { width: '100%', height: '100%', flow: 'paginated', spread: 'auto', allowScriptedContent: false })
        renditionRef.current = rendition

        rendition.on('relocated', (loc: { start: { cfi: string }; percentage?: number }) => {
          const here = loc.start.cfi
          setCfi(here)
          const pct = book?.locations.length() ? book.locations.percentageFromCfi(here) * 100 : (loc.percentage ?? 0) * 100
          setPercent(pct)
          onProgressRef.current(here, pct)
        })
        rendition.on('rendered', (section: { href?: string }) => {
          const item = book?.navigation?.toc?.find((t) => section.href && t.href.split('#')[0] === section.href)
          setChapter(item?.label?.trim() ?? '')
        })

        await rendition.display(initialLocation || undefined)
        if (cancelled) return
        setReady(true)
        // Page-accurate percentages need a one-off pass over the book; the bar still moves meanwhile.
        void book.locations.generate(1024).then(() => {
          const current = renditionRef.current?.location?.start?.cfi
          if (current && !cancelled) setPercent(book!.locations.percentageFromCfi(current) * 100)
        })
      } catch {
        if (!cancelled) setError('This file could not be opened. It may be damaged or no longer available.')
      }
    })()

    return () => {
      cancelled = true
      renditionRef.current?.destroy()
      book?.destroy()
      renditionRef.current = null
      bookRef.current = null
    }
    // initialLocation is only used for the first display
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url])

  // Font size and light/dark colours.
  useEffect(() => {
    const r = renditionRef.current
    if (!r || !ready) return
    r.themes.fontSize(`${font}%`)
    r.themes.override('color', theme === 'dark' ? '#e8ecf5' : '#172033')
    r.themes.override('background', theme === 'dark' ? '#161b2e' : '#ffffff')
  }, [font, theme, ready])

  const next = useCallback(() => void renditionRef.current?.next(), [])
  const prev = useCallback(() => void renditionRef.current?.prev(), [])

  // Arrow keys in the page frame and in the surrounding document.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return
      if (e.key === 'ArrowRight') next()
      if (e.key === 'ArrowLeft') prev()
    }
    window.addEventListener('keydown', onKey)
    const r = renditionRef.current
    r?.on('keyup', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      r?.off('keyup', onKey)
    }
  }, [next, prev, ready])

  const here = bookmarks.find((b) => b.location === cfi)
  const toggleBookmark = () => {
    if (!cfi) return
    onBookmarksChange(
      here ? bookmarks.filter((b) => b.id !== here.id) : [...bookmarks, newBookmark(cfi, `${chapter || 'Bookmark'} · ${Math.round(percent)}%`)],
    )
  }

  if (error) {
    return (
      <div className="mx-auto max-w-lg pt-10">
        <Alert kind="error">{error}</Alert>
      </div>
    )
  }

  return (
    <ReaderChrome
      title={title}
      backTo={backTo}
      bookmarks={bookmarks}
      currentBookmarked={Boolean(here)}
      onToggleBookmark={toggleBookmark}
      onOpenBookmark={(b) => void renditionRef.current?.display(b.location)}
      onRemoveBookmark={(id) => onBookmarksChange(bookmarks.filter((b) => b.id !== id))}
      percent={percent}
      statusText={ready ? `${chapter ? `${chapter} · ` : ''}${Math.round(percent)}%` : 'Loading…'}
      controls={
        <>
          <button type="button" className={readerIconButton} onClick={prev} disabled={!ready} aria-label="Previous page">
            <ChevronLeft size={18} />
          </button>
          <button type="button" className={readerIconButton} onClick={next} disabled={!ready} aria-label="Next page">
            <ChevronRight size={18} />
          </button>
          <span className="mx-1 hidden h-5 w-px bg-line sm:block" aria-hidden />
          <button type="button" className={readerIconButton} onClick={() => setFont((f) => Math.max(MIN_FONT, f - FONT_STEP))} disabled={font <= MIN_FONT} aria-label="Smaller text">
            <Minus size={16} />
          </button>
          <button type="button" onClick={() => setFont(100)} className="hidden h-9 min-w-12 rounded-full px-2 text-xs font-medium tabular-nums text-ink hover:bg-surface-2 sm:block" aria-label="Reset text size">
            {font}%
          </button>
          <button type="button" className={readerIconButton} onClick={() => setFont((f) => Math.min(MAX_FONT, f + FONT_STEP))} disabled={font >= MAX_FONT} aria-label="Larger text">
            <Plus size={16} />
          </button>
        </>
      }
    >
      <div className="relative h-full bg-surface">
        <div ref={hostRef} className="h-full px-2" aria-label="Book text" />
        {!ready && (
          <p className="absolute inset-0 grid place-items-center text-sm text-muted" role="status">
            Opening book…
          </p>
        )}
      </div>
    </ReaderChrome>
  )
}
