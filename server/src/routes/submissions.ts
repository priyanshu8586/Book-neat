import { Router } from 'express'
import { z } from 'zod'
import { badRequest, conflict, forbidden, notFound } from '../lib/errors.js'
import { requireAuth } from '../middleware/auth.js'
import { submitLimiter } from '../middleware/rateLimit.js'
import { supabaseAdmin } from '../services/supabase.js'

export const submissionsRouter = Router()

const submitSchema = z.object({
  bookId: z.uuid('Invalid book id.'),
  rightsConfirmed: z.literal(true, { error: 'You must confirm you have the rights to publish this book.' }),
})

/**
 * Submit a draft book for admin review. Done on the server so the checks cannot be skipped:
 * ownership, rights confirmation, a readable file, and a status change that only moves draft -> pending.
 */
submissionsRouter.post('/', requireAuth, submitLimiter, async (req, res) => {
  const { bookId } = submitSchema.parse(req.body)
  const user = req.user!

  const { data: book, error } = await supabaseAdmin
    .from('books')
    .select('id,title,description,file_path,status,author_id,authors!inner(user_id)')
    .eq('id', bookId)
    .maybeSingle()
  if (error) throw error
  if (!book) throw notFound('Book not found.')
  if ((book.authors as unknown as { user_id: string }).user_id !== user.id) {
    throw forbidden('You can only submit your own books.')
  }
  if (book.status !== 'draft' && book.status !== 'rejected') {
    throw conflict('This book has already been submitted.')
  }
  if (!book.file_path) throw badRequest('Upload the PDF or EPUB file before submitting.')
  if (book.description.trim().length < 20) throw badRequest('Add a description of at least 20 characters first.')

  // Compare-and-set on the old status so two quick clicks cannot create two submissions.
  const { data: moved, error: moveErr } = await supabaseAdmin
    .from('books')
    .update({ status: 'pending' })
    .eq('id', book.id)
    .eq('status', book.status)
    .select('id')
  if (moveErr) throw moveErr
  if (!moved || moved.length === 0) throw conflict('This book has already been submitted.')

  const { error: subErr } = await supabaseAdmin
    .from('book_submissions')
    .insert({ book_id: book.id, author_id: book.author_id, rights_confirmed: true })
  if (subErr) {
    await supabaseAdmin.from('books').update({ status: book.status }).eq('id', book.id)
    throw subErr
  }

  // Tell active admins there is something to review. Failure here must not fail the submission.
  const { data: admins } = await supabaseAdmin.from('profiles').select('id').eq('role', 'admin').eq('status', 'active')
  if (admins && admins.length > 0) {
    await supabaseAdmin.from('notifications').insert(
      admins.map((a) => ({
        user_id: a.id,
        title: 'New book awaiting review',
        body: `"${book.title}" was submitted for approval.`,
      })),
    )
  }

  res.status(201).json({ status: 'pending' })
})
