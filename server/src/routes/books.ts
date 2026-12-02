import { randomUUID } from 'node:crypto'
import { Router } from 'express'
import { z } from 'zod'
import { badRequest, conflict, forbidden, HttpError, notFound } from '../lib/errors.js'
import { detectBook, detectImage } from '../lib/fileSignature.js'
import { requireAuth } from '../middleware/auth.js'
import { readLimiter, uploadLimiter } from '../middleware/rateLimit.js'
import { uploadBook, uploadCover } from '../middleware/upload.js'
import { canReadBook } from '../services/entitlements.js'
import { supabaseAdmin } from '../services/supabase.js'

export const booksRouter = Router()

const idParams = z.object({ id: z.uuid('Invalid book id.') })
const SIGNED_URL_SECONDS = 60 * 60
const VIEW_COOLDOWN_MS = 6 * 60 * 60 * 1000

interface OwnedBook {
  id: string
  status: string
  cover_path: string | null
  file_path: string | null
}

/** Loads a book and checks that the caller is its author. Only draft/rejected books can be changed. */
async function loadEditableBook(bookId: string, userId: string, isAdmin = false): Promise<OwnedBook> {
  const { data, error } = await supabaseAdmin
    .from('books')
    .select('id,status,cover_path,file_path,authors!inner(user_id)')
    .eq('id', bookId)
    .maybeSingle()
  if (error) throw error
  if (!data) throw notFound('Book not found.')
  const authorUserId = (data.authors as unknown as { user_id: string }).user_id
  // Admins may replace files on any book (e.g. a corrected PDF); authors only on their own draft/rejected books.
  if (isAdmin) return data as unknown as OwnedBook
  if (authorUserId !== userId) throw forbidden('You can only edit your own books.')
  if (data.status !== 'draft' && data.status !== 'rejected') {
    throw conflict('This book is under review or already published, so its files cannot be changed.')
  }
  return data as unknown as OwnedBook
}

async function removeQuietly(bucket: string, path: string | null) {
  if (path) await supabaseAdmin.storage.from(bucket).remove([path])
}

// ---- Upload a cover image -------------------------------------------------------------------
booksRouter.post('/:id/cover', requireAuth, uploadLimiter, uploadCover, async (req, res) => {
  const { id } = idParams.parse(req.params)
  const user = req.user!
  const book = await loadEditableBook(id, user.id, user.role === 'admin')

  if (!req.file) throw badRequest('Choose an image to upload.')
  const image = detectImage(req.file.buffer)
  if (!image) throw badRequest('Covers must be a JPG, PNG or WebP image.')

  // Random file name inside the user's own folder; the original file name is never used.
  const path = `${user.id}/${randomUUID()}.${image.ext}`
  const { error: upErr } = await supabaseAdmin.storage.from('covers').upload(path, req.file.buffer, {
    contentType: image.mime,
    upsert: false,
  })
  if (upErr) throw upErr

  const { error } = await supabaseAdmin.from('books').update({ cover_path: path }).eq('id', book.id)
  if (error) {
    await removeQuietly('covers', path)
    throw error
  }
  await removeQuietly('covers', book.cover_path)
  res.status(201).json({ path })
})

// ---- Upload the PDF / EPUB itself -----------------------------------------------------------
booksRouter.post('/:id/file', requireAuth, uploadLimiter, uploadBook, async (req, res) => {
  const { id } = idParams.parse(req.params)
  const user = req.user!
  const book = await loadEditableBook(id, user.id, user.role === 'admin')

  if (!req.file) throw badRequest('Choose a PDF or EPUB file to upload.')
  const detected = detectBook(req.file.buffer)
  if (!detected) throw badRequest('Only valid PDF or EPUB files are accepted.')

  const path = `${user.id}/${randomUUID()}.${detected.format}`
  const { error: upErr } = await supabaseAdmin.storage.from('book-files').upload(path, req.file.buffer, {
    contentType: detected.mime,
    upsert: false,
  })
  if (upErr) throw upErr

  const { error } = await supabaseAdmin
    .from('books')
    .update({ file_path: path, file_format: detected.format })
    .eq('id', book.id)
  if (error) {
    await removeQuietly('book-files', path)
    throw error
  }
  await removeQuietly('book-files', book.file_path)
  res.status(201).json({ path, format: detected.format })
})

// ---- Short-lived signed URL for the reader --------------------------------------------------
booksRouter.get('/:id/read-url', requireAuth, readLimiter, async (req, res) => {
  const { id } = idParams.parse(req.params)
  const user = req.user!

  const { data: book, error } = await supabaseAdmin
    .from('books')
    .select('id,status,is_premium,file_path,file_format,authors!inner(user_id)')
    .eq('id', id)
    .maybeSingle()
  if (error) throw error

  const isOwner = book ? (book.authors as unknown as { user_id: string }).user_id === user.id : false
  const isAdmin = user.role === 'admin'
  // Unpublished books are invisible to everyone except their author and admins.
  if (!book || (book.status !== 'published' && !isOwner && !isAdmin)) throw notFound('Book not found.')
  if (!book.file_path || !book.file_format) throw notFound('This book has no readable file yet.')

  const allowed = await canReadBook({ userId: user.id, isAdmin, isOwner, bookIsPremium: book.is_premium })
  if (!allowed) {
    throw new HttpError(403, 'This is a premium book. Choose a plan to read it.', 'subscription_required')
  }

  const { data: signed, error: signErr } = await supabaseAdmin.storage
    .from('book-files')
    .createSignedUrl(book.file_path, SIGNED_URL_SECONDS)
  if (signErr || !signed) throw signErr ?? new Error('Could not sign URL')

  res.set('Cache-Control', 'no-store')
  res.json({ url: signed.signedUrl, format: book.file_format, expiresIn: SIGNED_URL_SECONDS })
})

// ---- Record a view (feeds "recently viewed" and popularity) ---------------------------------
booksRouter.post('/:id/view', requireAuth, readLimiter, async (req, res) => {
  const { id } = idParams.parse(req.params)
  const user = req.user!

  const { data: book } = await supabaseAdmin.from('books').select('id').eq('id', id).eq('status', 'published').maybeSingle()
  if (!book) throw notFound('Book not found.')

  const { data: previous } = await supabaseAdmin
    .from('book_views')
    .select('viewed_at')
    .eq('user_id', user.id)
    .eq('book_id', id)
    .maybeSingle()

  await supabaseAdmin
    .from('book_views')
    .upsert({ user_id: user.id, book_id: id, viewed_at: new Date().toISOString() }, { onConflict: 'user_id,book_id' })

  // One popularity point per reader per book every 6 hours, so refreshing cannot inflate the counter.
  const counted = !previous || Date.now() - new Date(previous.viewed_at).getTime() > VIEW_COOLDOWN_MS
  if (counted) await supabaseAdmin.rpc('increment_book_views', { p_book_id: id })

  res.status(204).end()
})
