import { Router } from 'express'
import { z } from 'zod'
import { badRequest } from '../lib/errors.js'
import { optionalAuth } from '../middleware/auth.js'
import { formLimiter } from '../middleware/rateLimit.js'
import { supabaseAdmin } from '../services/supabase.js'

export const publicRouter = Router()

// Hidden "website" field: real users never fill it, simple bots do. Pretend it worked and drop it.
const honeypot = z.string().max(200).optional()

const contactSchema = z.object({
  name: z.string().trim().min(2, 'Enter your name.').max(120),
  email: z.email('Enter a valid email address.').max(254),
  message: z.string().trim().min(10, 'Write at least 10 characters.').max(4000),
  website: honeypot,
})

const newsletterSchema = z.object({
  email: z.email('Enter a valid email address.').max(254),
  website: honeypot,
})

const copyrightSchema = z.object({
  bookId: z.uuid('Invalid book.'),
  name: z.string().trim().min(2, 'Enter your name.').max(120),
  email: z.email('Enter a valid email address.').max(254),
  details: z.string().trim().min(20, 'Please describe the concern in at least 20 characters.').max(4000),
  website: honeypot,
})

publicRouter.post('/contact', formLimiter, async (req, res) => {
  const body = contactSchema.parse(req.body)
  if (!body.website) {
    const { error } = await supabaseAdmin
      .from('contact_messages')
      .insert({ name: body.name, email: body.email, message: body.message })
    if (error) throw error
  }
  res.status(201).json({ ok: true })
})

publicRouter.post('/newsletter', formLimiter, async (req, res) => {
  const body = newsletterSchema.parse(req.body)
  if (!body.website) {
    // Duplicates are ignored silently so the response never reveals who is subscribed.
    const { error } = await supabaseAdmin
      .from('newsletter_subscribers')
      .upsert({ email: body.email.toLowerCase() }, { onConflict: 'email', ignoreDuplicates: true })
    if (error) throw error
  }
  res.status(201).json({ ok: true })
})

publicRouter.post('/copyright-report', formLimiter, optionalAuth, async (req, res) => {
  const body = copyrightSchema.parse(req.body)
  if (!body.website) {
    const { data: book } = await supabaseAdmin.from('books').select('id').eq('id', body.bookId).maybeSingle()
    if (!book) throw badRequest('That book could not be found.')
    const { error } = await supabaseAdmin.from('copyright_reports').insert({
      book_id: body.bookId,
      reporter_id: req.user?.id ?? null,
      reporter_name: body.name,
      reporter_email: body.email,
      details: body.details,
    })
    if (error) throw error
  }
  res.status(201).json({ ok: true })
})
