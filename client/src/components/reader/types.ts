import type { Bookmark } from '../../lib/progress'

/** Props shared by PdfReader and EpubReader. The Reader page owns the saved state. */
export interface ReaderProps {
  title: string
  backTo: string
  url: string
  /** Where to resume ("" = start). PDF: page number as text. EPUB: a CFI. */
  initialLocation: string
  bookmarks: Bookmark[]
  onBookmarksChange: (next: Bookmark[]) => void
  onProgress: (location: string, percent: number) => void
}
