import * as pdfjs from 'pdfjs-dist'
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { ChevronLeft, ChevronRight, Minus, Plus } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { newBookmark } from '../../lib/progress'
import { Alert } from '../ui/Form'
import { ReaderChrome, readerIconButton } from './ReaderChrome'
import type { ReaderProps } from './types'

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl

const MIN_ZOOM = 0.6
const MAX_ZOOM = 3
const ZOOM_STEP = 0.2

export default function PdfReader({ title, backTo, url, initialLocation, bookmarks, onBookmarksChange, onProgress }: ReaderProps) {
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [page, setPage] = useState(() => Math.max(1, parseInt(initialLocation, 10) || 1))
  const [zoom, setZoom] = useState(1)
  const [boxWidth, setBoxWidth] = useState(0)
  const [rendering, setRendering] = useState(true)
  const [pageInput, setPageInput] = useState('')
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)

  const numPages = pdf?.numPages ?? 0

  // Load the document from the signed URL.
  useEffect(() => {
    let cancelled = false
    const task = pdfjs.getDocument({ url })
    task.promise
      .then((doc) => {
        if (cancelled) return // the loading task is destroyed in the cleanup below, which frees the document
        setPdf(doc)
        setPage((p) => Math.min(Math.max(1, p), doc.numPages))
      })
      .catch(() => !cancelled && setLoadError('This file could not be opened. It may be damaged or no longer available.'))
    return () => {
      cancelled = true
      void task.destroy()
    }
  }, [url])

  // Track the width of the reading area so "100%" always means fit-to-width.
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const ro = new ResizeObserver(() => setBoxWidth(el.clientWidth))
    ro.observe(el)
    setBoxWidth(el.clientWidth)
    return () => ro.disconnect()
  }, [])

  // Render the current page. Any render still in flight is cancelled first.
  useEffect(() => {
    if (!pdf || !boxWidth) return
    let cancelled = false
    let task: RenderTask | null = null
    setRendering(true)
    pdf
      .getPage(page)
      .then((p) => {
        const canvas = canvasRef.current
        if (cancelled || !canvas) return
        const base = p.getViewport({ scale: 1 })
        const scale = ((boxWidth - 32) / base.width) * zoom
        const viewport = p.getViewport({ scale })
        const ratio = window.devicePixelRatio || 1
        canvas.width = Math.floor(viewport.width * ratio)
        canvas.height = Math.floor(viewport.height * ratio)
        canvas.style.width = `${Math.floor(viewport.width)}px`
        canvas.style.height = `${Math.floor(viewport.height)}px`
        const ctx = canvas.getContext('2d')
        if (!ctx) return
        task = p.render({ canvas, canvasContext: ctx, viewport, transform: ratio !== 1 ? [ratio, 0, 0, ratio, 0, 0] : undefined })
        return task.promise.then(() => !cancelled && setRendering(false))
      })
      .catch((e: { name?: string }) => {
        if (e?.name !== 'RenderingCancelledException' && !cancelled) setLoadError('This page could not be displayed.')
      })
    return () => {
      cancelled = true
      task?.cancel()
    }
  }, [pdf, page, zoom, boxWidth])

  // Report progress whenever the page changes.
  useEffect(() => {
    if (numPages > 0) onProgress(String(page), (page / numPages) * 100)
  }, [page, numPages, onProgress])

  const goTo = useCallback(
    (n: number) => {
      if (!numPages) return
      setPage(Math.min(Math.max(1, n), numPages))
      scrollRef.current?.scrollTo({ top: 0 })
    },
    [numPages],
  )

  // Keyboard: left/right arrows turn pages (ignored while typing in a field).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA') return
      if (e.key === 'ArrowRight' || e.key === 'PageDown') goTo(page + 1)
      if (e.key === 'ArrowLeft' || e.key === 'PageUp') goTo(page - 1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [goTo, page])

  const here = bookmarks.find((b) => b.location === String(page))
  const toggleBookmark = () =>
    onBookmarksChange(here ? bookmarks.filter((b) => b.id !== here.id) : [...bookmarks, newBookmark(String(page), `Page ${page}`)])

  if (loadError) {
    return (
      <div className="mx-auto max-w-lg pt-10">
        <Alert kind="error">{loadError}</Alert>
      </div>
    )
  }

  const btn = `${readerIconButton}`
  return (
    <ReaderChrome
      title={title}
      backTo={backTo}
      bookmarks={bookmarks}
      currentBookmarked={Boolean(here)}
      onToggleBookmark={toggleBookmark}
      onOpenBookmark={(b) => goTo(parseInt(b.location, 10) || 1)}
      onRemoveBookmark={(id) => onBookmarksChange(bookmarks.filter((b) => b.id !== id))}
      percent={numPages ? (page / numPages) * 100 : 0}
      statusText={numPages ? `Page ${page} of ${numPages}` : 'Loading…'}
      controls={
        <>
          <button type="button" className={btn} onClick={() => goTo(page - 1)} disabled={page <= 1} aria-label="Previous page">
            <ChevronLeft size={18} />
          </button>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              const n = parseInt(pageInput, 10)
              if (!Number.isNaN(n)) goTo(n)
              setPageInput('')
            }}
          >
            <label className="sr-only" htmlFor="pdf-page">
              Go to page
            </label>
            <input
              id="pdf-page"
              inputMode="numeric"
              value={pageInput}
              onChange={(e) => setPageInput(e.target.value.replace(/\D/g, '').slice(0, 5))}
              placeholder={String(page)}
              className="h-8 w-12 rounded-lg border border-line bg-surface text-center text-sm text-ink focus:border-primary focus:outline-none"
            />
          </form>
          <button type="button" className={btn} onClick={() => goTo(page + 1)} disabled={!numPages || page >= numPages} aria-label="Next page">
            <ChevronRight size={18} />
          </button>
          <span className="mx-1 hidden h-5 w-px bg-line sm:block" aria-hidden />
          <button type="button" className={btn} onClick={() => setZoom((z) => Math.max(MIN_ZOOM, +(z - ZOOM_STEP).toFixed(2)))} disabled={zoom <= MIN_ZOOM} aria-label="Zoom out">
            <Minus size={16} />
          </button>
          <button type="button" onClick={() => setZoom(1)} className="hidden h-9 min-w-12 rounded-full px-2 text-xs font-medium tabular-nums text-ink hover:bg-surface-2 sm:block" aria-label="Reset zoom">
            {Math.round(zoom * 100)}%
          </button>
          <button type="button" className={btn} onClick={() => setZoom((z) => Math.min(MAX_ZOOM, +(z + ZOOM_STEP).toFixed(2)))} disabled={zoom >= MAX_ZOOM} aria-label="Zoom in">
            <Plus size={16} />
          </button>
        </>
      }
    >
      <div ref={scrollRef} className="h-full overflow-auto bg-surface-2 p-4" tabIndex={0} aria-label="Page content">
        <canvas ref={canvasRef} className="mx-auto block bg-white shadow-card" aria-label={`Page ${page}`} />
        {(rendering || !pdf) && (
          <p className="pt-4 text-center text-sm text-muted" role="status">
            {pdf ? 'Rendering page…' : 'Opening book…'}
          </p>
        )}
      </div>
    </ReaderChrome>
  )
}
