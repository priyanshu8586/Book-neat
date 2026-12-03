import { Router } from 'express'
import { z } from 'zod'
import { badRequest, conflict, forbidden, HttpError, notFound } from '../lib/errors.js'
import { slugify } from '../lib/slug.js'
import { PLAN_IDS, type PlanId } from '../lib/planDefaults.js'
import { requireAuth, requireRole } from '../middleware/auth.js'
import { priceInfo } from './billing.js'
import { currentPriceId, isMissingTable, loadCards, storedPriceIds } from '../services/plans.js'
import { getStripe, type PaidPlan } from '../services/stripe.js'
import type Stripe from 'stripe'
import { supabaseAdmin } from '../services/supabase.js'

/**
 * Every route here sits behind requireAuth + requireRole('admin'). The role is read from the
 * `profiles` table on every request (never from the client), so hiding admin links in the UI is
 * only a convenience, not the security boundary.
 */
export const adminRouter = Router()
adminRouter.use(requireAuth, requireRole('admin'))

const idParams = z.object({ id: z.uuid('Invalid id.') })
const paging = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
})
const range = (p: { page: number; pageSize: number }) => [(p.page - 1) * p.pageSize, p.page * p.pageSize - 1] as const
// Search text goes into a PostgREST filter, so strip characters that have meaning there.
const cleanQuery = (q: string) => q.replace(/[%,()*\\]/g, ' ').trim().slice(0, 80)

async function notify(userId: string, title: string, body = '') {
  // Notifications are best-effort: a failure here must never undo the admin action.
  await supabaseAdmin.from('notifications').insert({ user_id: userId, title, body })
}

async function emailsFor(ids: string[]) {
  const map: Record<string, string> = {}
  await Promise.all(
    ids.map(async (id) => {
      const { data } = await supabaseAdmin.auth.admin.getUserById(id)
      if (data?.user?.email) map[id] = data.user.email
    }),
  )
  return map
}

async function count(table: string, filter?: (q: any) => any) {
  let q: any = supabaseAdmin.from(table).select('id', { count: 'exact', head: true })
  if (filter) q = filter(q)
  const { count: n, error } = await q
  if (error) throw error
  return n ?? 0
}

// ---- Overview numbers -----------------------------------------------------------------------
adminRouter.get('/stats', async (_req, res) => {
  const [users, authors, books, pending, openReports, activeSubs] = await Promise.all([
    count('profiles'),
    count('authors'),
    count('books', (q) => q.eq('status', 'published')),
    count('books', (q) => q.eq('status', 'pending')),
    count('copyright_reports', (q) => q.in('status', ['open', 'reviewing'])),
    count('subscriptions', (q) => q.neq('plan', 'free').in('status', ['active', 'trialing'])),
  ])
  res.json({ users, authors, publishedBooks: books, pendingReviews: pending, openReports, paidSubscriptions: activeSubs })
})

// ---- Review queue ---------------------------------------------------------------------------
adminRouter.get('/reviews', async (_req, res) => {
  const { data, error } = await supabaseAdmin
    .from('books')
    .select('id,title,slug,description,cover_path,file_format,language,is_premium,license_type,copyright_notice,created_at,authors(id,display_name,verified)')
    .eq('status', 'pending')
    .order('updated_at', { ascending: true })
    .limit(100)
  if (error) throw error
  const ids = (data ?? []).map((b) => b.id)
  const { data: subs } = ids.length
    ? await supabaseAdmin.from('book_submissions').select('book_id,rights_confirmed,submitted_at').in('book_id', ids).eq('status', 'pending')
    : { data: [] as { book_id: string; rights_confirmed: boolean; submitted_at: string }[] }
  res.json({
    items: (data ?? []).map((b) => ({ ...b, submission: subs?.find((s) => s.book_id === b.id) ?? null })),
  })
})

const reviewSchema = z
  .object({ decision: z.enum(['approve', 'reject']), note: z.string().trim().max(2000).optional() })
  .refine((v) => v.decision === 'approve' || (v.note && v.note.length >= 5), {
    message: 'Please explain what the author should fix (at least 5 characters).',
    path: ['note'],
  })

adminRouter.post('/reviews/:id', async (req, res) => {
  const { id } = idParams.parse(req.params)
  const { decision, note } = reviewSchema.parse(req.body)
  const admin = req.user!

  const { data: book, error } = await supabaseAdmin
    .from('books')
    .select('id,title,status,file_path,file_format,published_on,authors!inner(user_id)')
    .eq('id', id)
    .maybeSingle()
  if (error) throw error
  if (!book) throw notFound('Book not found.')
  if (book.status !== 'pending') throw conflict('This book is not waiting for review.')
  if (decision === 'approve' && (!book.file_path || !book.file_format)) {
    throw badRequest('This book has no file, so it cannot be published.')
  }
  if (decision === 'approve') {
    // Publishing requires the author's recorded confirmation that they hold the distribution rights.
    const { data: sub, error: subErr } = await supabaseAdmin
      .from('book_submissions')
      .select('id')
      .eq('book_id', id)
      .eq('status', 'pending')
      .eq('rights_confirmed', true)
      .limit(1)
    if (subErr) throw subErr
    if (!sub || sub.length === 0) throw conflict('There is no rights confirmation on record for this submission, so it cannot be approved.')
  }

  const patch =
    decision === 'approve'
      ? { status: 'published', published_on: book.published_on ?? new Date().toISOString().slice(0, 10) }
      : { status: 'rejected' }
  // Compare-and-set: only moves the book if it is still pending (two admins cannot both decide).
  const { data: moved, error: moveErr } = await supabaseAdmin.from('books').update(patch).eq('id', id).eq('status', 'pending').select('id')
  if (moveErr) throw moveErr
  if (!moved || moved.length === 0) throw conflict('Someone else already reviewed this book.')

  await supabaseAdmin
    .from('book_submissions')
    .update({
      status: decision === 'approve' ? 'approved' : 'rejected',
      reviewer_id: admin.id,
      review_note: note || null,
      reviewed_at: new Date().toISOString(),
    })
    .eq('book_id', id)
    .eq('status', 'pending')

  const authorUser = (book.authors as unknown as { user_id: string }).user_id
  await notify(
    authorUser,
    decision === 'approve' ? 'Your book was published' : 'Your book needs changes',
    decision === 'approve' ? `"${book.title}" is now live in the library.` : `"${book.title}": ${note}`,
  )
  res.json({ status: patch.status })
})

// ---- Books ----------------------------------------------------------------------------------
const bookStatus = z.enum(['draft', 'pending', 'published', 'rejected', 'archived'])

adminRouter.get('/books', async (req, res) => {
  const q = paging.extend({ status: bookStatus.optional(), q: z.string().optional() }).parse(req.query)
  const [from, to] = range(q)
  let query = supabaseAdmin
    .from('books')
    .select('id,title,slug,status,is_featured,is_premium,file_format,view_count,created_at,authors(display_name)', { count: 'exact' })
    .order('created_at', { ascending: false })
    .range(from, to)
  if (q.status) query = query.eq('status', q.status)
  const term = q.q ? cleanQuery(q.q) : ''
  if (term) query = query.ilike('title', `%${term}%`)
  const { data, count: total, error } = await query
  if (error) throw error
  res.json({ items: data ?? [], total: total ?? 0 })
})

const bookEdit = z.object({
  title: z.string().trim().min(1).max(200),
  authorId: z.uuid(),
  categoryId: z.uuid().nullable().optional(),
  description: z.string().trim().max(5000).default(''),
  language: z.string().trim().min(2).max(10).default('en'),
  isPremium: z.boolean().default(false),
  priceCents: z.number().int().min(0).max(1_000_000).default(0),
  isFeatured: z.boolean().default(false),
})

adminRouter.post('/books', async (req, res) => {
  const b = bookEdit.parse(req.body)
  const { data, error } = await supabaseAdmin
    .from('books')
    .insert({
      title: b.title,
      slug: slugify(b.title, { unique: true }),
      author_id: b.authorId,
      category_id: b.categoryId ?? null,
      description: b.description,
      language: b.language,
      is_premium: b.isPremium,
      price_cents: b.priceCents,
      is_featured: b.isFeatured,
      status: 'draft',
    })
    .select('id')
  if (error) throw error
  res.status(201).json({ id: data![0].id })
})

const bookPatch = z.object({
  // 'published' here only RESTORES an archived book. New books reach 'published' through the review queue.
  status: z.enum(['published', 'archived']).optional(),
  isFeatured: z.boolean().optional(),
  isPremium: z.boolean().optional(),
  title: z.string().trim().min(1).max(200).optional(),
  description: z.string().trim().max(5000).optional(),
  categoryId: z.uuid().nullable().optional(),
})

adminRouter.patch('/books/:id', async (req, res) => {
  const { id } = idParams.parse(req.params)
  const p = bookPatch.parse(req.body)
  const patch: Record<string, unknown> = {}
  if (p.status !== undefined) patch.status = p.status
  if (p.isFeatured !== undefined) patch.is_featured = p.isFeatured
  if (p.isPremium !== undefined) patch.is_premium = p.isPremium
  if (p.title !== undefined) patch.title = p.title
  if (p.description !== undefined) patch.description = p.description
  if (p.categoryId !== undefined) patch.category_id = p.categoryId
  if (Object.keys(patch).length === 0) throw badRequest('Nothing to change.')

  if (p.status === 'published') {
    const { data: cur } = await supabaseAdmin.from('books').select('status,file_path,published_on').eq('id', id).limit(1)
    if (!cur?.[0]) throw notFound('Book not found.')
    if (cur[0].status !== 'archived') throw conflict('Only archived books can be restored. Other books are published through the review queue.')
    if (!cur[0].file_path) throw badRequest('Upload a file before publishing this book.')
    if (!cur[0].published_on) patch.published_on = new Date().toISOString().slice(0, 10)
  }
  const { data, error } = await supabaseAdmin.from('books').update(patch).eq('id', id).select('id')
  if (error) throw error
  if (!data || data.length === 0) throw notFound('Book not found.')
  res.json({ ok: true })
})

adminRouter.delete('/books/:id', async (req, res) => {
  const { id } = idParams.parse(req.params)
  const { data: rows, error } = await supabaseAdmin.from('books').select('id,cover_path,file_path').eq('id', id).limit(1)
  if (error) throw error
  const book = rows?.[0]
  if (!book) throw notFound('Book not found.')
  const { error: delErr } = await supabaseAdmin.from('books').delete().eq('id', id)
  if (delErr) throw delErr
  if (book.cover_path) await supabaseAdmin.storage.from('covers').remove([book.cover_path])
  if (book.file_path) await supabaseAdmin.storage.from('book-files').remove([book.file_path])
  res.status(204).end()
})

// ---- Categories -----------------------------------------------------------------------------
const categorySchema = z.object({
  name: z.string().trim().min(2).max(60),
  description: z.string().trim().max(500).optional(),
})

adminRouter.get('/categories', async (_req, res) => {
  const { data, error } = await supabaseAdmin.from('categories').select('id,name,slug,description,books(count)').order('name')
  if (error) throw error
  res.json({
    items: (data ?? []).map((c) => ({
      id: c.id,
      name: c.name,
      slug: c.slug,
      description: c.description,
      bookCount: (c.books as unknown as { count: number }[])?.[0]?.count ?? 0,
    })),
  })
})

adminRouter.post('/categories', async (req, res) => {
  const c = categorySchema.parse(req.body)
  const slug = slugify(c.name)
  if (!slug) throw badRequest('Use letters or numbers in the category name.')
  const { data, error } = await supabaseAdmin.from('categories').insert({ name: c.name, slug, description: c.description || null }).select('id')
  if (error) {
    if ((error as { code?: string }).code === '23505') throw conflict('A category with this name already exists.')
    throw error
  }
  res.status(201).json({ id: data![0].id })
})

adminRouter.patch('/categories/:id', async (req, res) => {
  const { id } = idParams.parse(req.params)
  const c = categorySchema.parse(req.body)
  const slug = slugify(c.name)
  if (!slug) throw badRequest('Use letters or numbers in the category name.')
  const { data, error } = await supabaseAdmin.from('categories').update({ name: c.name, slug, description: c.description || null }).eq('id', id).select('id')
  if (error) {
    if ((error as { code?: string }).code === '23505') throw conflict('A category with this name already exists.')
    throw error
  }
  if (!data || data.length === 0) throw notFound('Category not found.')
  res.json({ ok: true })
})

adminRouter.delete('/categories/:id', async (req, res) => {
  const { id } = idParams.parse(req.params)
  // books.category_id is ON DELETE SET NULL, so books stay and simply become uncategorised.
  const { error } = await supabaseAdmin.from('categories').delete().eq('id', id)
  if (error) throw error
  res.status(204).end()
})

// ---- Copyright reports ----------------------------------------------------------------------
adminRouter.get('/reports', async (req, res) => {
  const q = paging.extend({ status: z.enum(['open', 'reviewing', 'resolved', 'dismissed']).optional() }).parse(req.query)
  const [from, to] = range(q)
  let query = supabaseAdmin
    .from('copyright_reports')
    .select('id,book_id,reporter_name,reporter_email,details,status,created_at,books(title,slug,status)', { count: 'exact' })
    .order('created_at', { ascending: false })
    .range(from, to)
  if (q.status) query = query.eq('status', q.status)
  const { data, count: total, error } = await query
  if (error) throw error
  res.json({ items: data ?? [], total: total ?? 0 })
})

const reportPatch = z.object({
  status: z.enum(['reviewing', 'resolved', 'dismissed']),
  takedown: z.boolean().optional(),
})

adminRouter.patch('/reports/:id', async (req, res) => {
  const { id } = idParams.parse(req.params)
  const p = reportPatch.parse(req.body)
  if (p.takedown && p.status !== 'resolved') throw badRequest('A takedown can only be applied when resolving a report.')

  const { data: rows, error } = await supabaseAdmin.from('copyright_reports').select('id,book_id').eq('id', id).limit(1)
  if (error) throw error
  const report = rows?.[0]
  if (!report) throw notFound('Report not found.')

  if (p.takedown) {
    // Archiving hides the book from readers immediately; the files are kept as evidence.
    const { data: book } = await supabaseAdmin.from('books').update({ status: 'archived' }).eq('id', report.book_id).select('title,authors(user_id)')
    const b = book?.[0]
    if (b) {
      await notify(
        (b.authors as unknown as { user_id: string }).user_id,
        'A book was removed after a copyright report',
        `"${b.title}" was taken down. Contact support if you believe this was a mistake.`,
      )
    }
  }
  const { error: upErr } = await supabaseAdmin.from('copyright_reports').update({ status: p.status }).eq('id', id)
  if (upErr) throw upErr
  res.json({ ok: true })
})

// ---- Users ----------------------------------------------------------------------------------
adminRouter.get('/users', async (req, res) => {
  const q = paging.extend({ q: z.string().optional(), role: z.enum(['reader', 'author', 'admin']).optional() }).parse(req.query)
  const [from, to] = range(q)
  let query = supabaseAdmin
    .from('profiles')
    .select('id,full_name,role,status,created_at', { count: 'exact' })
    .order('created_at', { ascending: false })
    .range(from, to)
  if (q.role) query = query.eq('role', q.role)
  const term = q.q ? cleanQuery(q.q) : ''
  if (term) query = query.ilike('full_name', `%${term}%`)
  const { data, count: total, error } = await query
  if (error) throw error
  const emails = await emailsFor((data ?? []).map((u) => u.id))
  res.json({ items: (data ?? []).map((u) => ({ ...u, email: emails[u.id] ?? null })), total: total ?? 0 })
})

const userPatch = z.object({
  role: z.enum(['reader', 'author', 'admin']).optional(),
  status: z.enum(['active', 'suspended']).optional(),
})

adminRouter.patch('/users/:id', async (req, res) => {
  const { id } = idParams.parse(req.params)
  const p = userPatch.parse(req.body)
  if (p.role === undefined && p.status === undefined) throw badRequest('Nothing to change.')
  // An admin cannot lock themselves out (or demote the last admin by accident).
  if (id === req.user!.id && ((p.role && p.role !== 'admin') || p.status === 'suspended')) {
    throw forbidden('You cannot demote or suspend your own account.')
  }
  const { data, error } = await supabaseAdmin.from('profiles').update(p).eq('id', id).select('id')
  if (error) throw error
  if (!data || data.length === 0) throw notFound('User not found.')
  res.json({ ok: true })
})

// ---- Authors --------------------------------------------------------------------------------
adminRouter.get('/authors', async (req, res) => {
  const q = paging.extend({ q: z.string().optional() }).parse(req.query)
  const [from, to] = range(q)
  let query = supabaseAdmin
    .from('authors')
    .select('id,user_id,display_name,verified,created_at,books(count)', { count: 'exact' })
    .order('created_at', { ascending: false })
    .range(from, to)
  const term = q.q ? cleanQuery(q.q) : ''
  if (term) query = query.ilike('display_name', `%${term}%`)
  const { data, count: total, error } = await query
  if (error) throw error
  res.json({
    items: (data ?? []).map((a) => ({ ...a, books: undefined, bookCount: (a.books as unknown as { count: number }[])?.[0]?.count ?? 0 })),
    total: total ?? 0,
  })
})

adminRouter.patch('/authors/:id', async (req, res) => {
  const { id } = idParams.parse(req.params)
  const { verified } = z.object({ verified: z.boolean() }).parse(req.body)
  const { data, error } = await supabaseAdmin.from('authors').update({ verified }).eq('id', id).select('id')
  if (error) throw error
  if (!data || data.length === 0) throw notFound('Author not found.')
  res.json({ ok: true })
})

// ---- Subscriptions and payments (read-only; money changes only via Stripe webhooks) ---------
adminRouter.get('/subscriptions', async (req, res) => {
  const q = paging.extend({ plan: z.enum(['free', 'standard', 'premium']).optional(), q: z.string().optional() }).parse(req.query)
  const [from, to] = range(q)
  let userIds: string[] | null = null
  const term = q.q ? cleanQuery(q.q) : ''
  if (term) {
    const { data: found, error: findErr } = await supabaseAdmin.from('profiles').select('id').ilike('full_name', `%${term}%`).limit(200)
    if (findErr) throw findErr
    userIds = (found ?? []).map((p) => p.id)
    if (userIds.length === 0) return void res.json({ items: [], total: 0 })
  }
  let query = supabaseAdmin
    .from('subscriptions')
    .select('id,user_id,plan,status,current_period_end,cancel_at_period_end,manual_grant,stripe_subscription_id,created_at', { count: 'exact' })
    .order('created_at', { ascending: false })
    .range(from, to)
  if (q.plan) query = query.eq('plan', q.plan)
  if (userIds) query = query.in('user_id', userIds)
  const { data, count: total, error } = await query
  if (error) throw error
  const ids = (data ?? []).map((s) => s.user_id)
  const { data: profs } = ids.length ? await supabaseAdmin.from('profiles').select('id,full_name').in('id', ids) : { data: [] as { id: string; full_name: string }[] }
  res.json({
    items: (data ?? []).map(({ stripe_subscription_id, ...s }) => ({
      ...s,
      manual_grant: Boolean(s.manual_grant),
      stripe_managed: isStripeManaged({ ...s, stripe_subscription_id }),
      user_name: profs?.find((p) => p.id === s.user_id)?.full_name ?? '',
    })),
    total: total ?? 0,
  })
})

/** A paid plan that Stripe is billing right now. Only Stripe may change or cancel it. */
function isStripeManaged(s: { plan: string; status: string; stripe_subscription_id?: string | null }) {
  return Boolean(s.stripe_subscription_id) && s.plan !== 'free' && ['active', 'trialing', 'past_due'].includes(s.status)
}

const grantSchema = z.object({
  plan: z.enum(['free', 'standard', 'premium']),
  endsOn: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date like 2027-01-31.')
    .nullable()
    .optional(),
})

/**
 * Give someone a plan by hand (e.g. a free month), or put them back on Free. Refused while Stripe is billing them,
 * because Stripe would keep charging a plan they no longer have (and its next webhook would overwrite this anyway).
 */
adminRouter.put('/subscriptions/:userId', async (req, res) => {
  const { userId } = z.object({ userId: z.uuid('Invalid user id.') }).parse(req.params)
  const body = grantSchema.parse(req.body)

  const { data: person, error: personErr } = await supabaseAdmin.from('profiles').select('id').eq('id', userId).maybeSingle()
  if (personErr) throw personErr
  if (!person) throw notFound('User not found.')

  const { data: existing, error: exErr } = await supabaseAdmin
    .from('subscriptions')
    .select('id,plan,status,stripe_subscription_id')
    .eq('user_id', userId)
    .maybeSingle()
  if (exErr) throw exErr
  if (existing && isStripeManaged(existing)) {
    throw conflict('This person pays through Stripe. Change or cancel their plan in Stripe (Manage billing), so they are not charged for a plan they no longer have.')
  }

  let periodEnd: string | null = null
  if (body.plan === 'free') {
    if (body.endsOn) throw badRequest('The Free plan has no end date.')
  } else if (body.endsOn) {
    const end = new Date(`${body.endsOn}T23:59:59Z`)
    if (Number.isNaN(end.getTime()) || end.toISOString().slice(0, 10) !== body.endsOn) throw badRequest('That is not a real date.')
    if (end.getTime() <= Date.now()) throw badRequest('The end date must be in the future.')
    if (end.getTime() > Date.now() + 5 * 365 * 24 * 3600 * 1000) throw badRequest('The end date can be at most 5 years from now.')
    periodEnd = end.toISOString()
  }

  const row = {
    plan: body.plan,
    status: 'active',
    current_period_end: periodEnd,
    cancel_at_period_end: false,
    manual_grant: body.plan !== 'free',
    updated_at: new Date().toISOString(),
  }
  if (existing) {
    const { error } = await supabaseAdmin.from('subscriptions').update(row).eq('user_id', userId)
    if (error) throw error
  } else {
    const { error } = await supabaseAdmin.from('subscriptions').insert({ user_id: userId, ...row })
    if (error) throw error
  }

  // Tell the person. A failure here must not undo the change.
  const label = body.plan[0].toUpperCase() + body.plan.slice(1)
  await supabaseAdmin.from('notifications').insert({
    user_id: userId,
    title: 'Your plan was updated',
    body: body.plan === 'free' ? 'An administrator moved your account to the Free plan.' : `An administrator gave you the ${label} plan${body.endsOn ? ` until ${body.endsOn}` : ''}.`,
  })
  res.json({ plan: body.plan, manual_grant: row.manual_grant, current_period_end: periodEnd })
})

// ---- Plan cards: the admin edits the words on the Plans page and whether a paid plan can be bought --------
// Prices come from Stripe and the real limits are enforced in code, so neither is editable here.
adminRouter.get('/plans', async (_req, res) => {
  const [{ cards, stored }, standard, premium] = await Promise.all([loadCards(), priceInfo('standard'), priceInfo('premium')])
  res.json({
    cards,
    stored,
    prices: { free: 'Free', standard: standard?.label ?? null, premium: premium?.label ?? null },
    // Whole currency units, used to pre-fill the "new price" box.
    amounts: { standard: standard?.amount ?? null, premium: premium?.amount ?? null },
  })
})

const priceSchema = z.object({ amount: z.number({ error: 'Enter the price as a number, like 4.99.' }).min(1, 'The price must be at least 1.00.').max(999, 'The price can be at most 999.00.') })

/**
 * Create a NEW Stripe price for a paid plan (Stripe prices are never edited, only replaced). New subscribers pay it;
 * people who already subscribed keep their current price. Test-mode Stripe keys only (see services/stripe.ts).
 */
adminRouter.put('/plans/:plan/price', async (req, res) => {
  const { plan } = z.object({ plan: z.enum(['standard', 'premium']) }).parse(req.params)
  const { amount } = priceSchema.parse(req.body)
  const cents = Math.round(amount * 100)
  if (Math.abs(amount * 100 - cents) > 1e-6) throw badRequest('Use at most 2 decimals, like 4.99.')

  const stripe = getStripe() // 503 unless a Stripe TEST key is configured
  const known = await storedPriceIds()
  const currentId = await currentPriceId(plan as PaidPlan)

  let product: string
  let currency = 'usd'
  let interval: Stripe.PriceCreateParams.Recurring.Interval = 'month'
  if (currentId) {
    const old = await stripe.prices.retrieve(currentId)
    if (!old.recurring) throw conflict('The current Stripe price is not a subscription price, so it cannot be replaced here.')
    if (old.unit_amount === cents) throw conflict('That is already the price.')
    product = typeof old.product === 'string' ? old.product : old.product.id
    currency = old.currency
    interval = old.recurring.interval as Stripe.PriceCreateParams.Recurring.Interval
  } else {
    const { cards } = await loadCards()
    product = (await stripe.products.create({ name: `BookNest ${cards.find((c) => c.id === plan)?.name ?? plan}`, metadata: { plan } })).id
  }

  const created = await stripe.prices.create({ product, unit_amount: cents, currency, recurring: { interval }, metadata: { plan, set_by: 'admin' } })

  // Remember it, oldest first (the last one is the one new subscribers pay). Older ids stay so earlier subscribers keep their plan.
  const ids = [...known[plan as PaidPlan].filter((x) => x !== created.id), created.id]
  const { data: updated, error } = await supabaseAdmin.from('plan_settings').update({ stripe_price_ids: ids, updated_at: new Date().toISOString() }).eq('plan', plan).select('plan')
  if (error) {
    if (isMissingTable(error) || /stripe_price_ids/.test(error.message ?? '')) {
      throw new HttpError(503, 'Price editing is not set up yet. Run supabase/05_plans.sql in the Supabase SQL Editor first.', 'plans_not_set_up')
    }
    throw error
  }
  if (!updated || updated.length === 0) {
    const defaults = (await loadCards()).cards.find((c) => c.id === plan)!
    const { error: insErr } = await supabaseAdmin
      .from('plan_settings')
      .insert({ plan, name: defaults.name, blurb: defaults.blurb, features: defaults.features, is_visible: defaults.visible, stripe_price_ids: ids })
    if (insErr) throw insErr
  }
  const info = await priceInfo(plan as PaidPlan)
  res.json({ price: info?.label ?? null, amount: info?.amount ?? amount })
})

const planSchema = z.object({
  name: z.string().trim().min(2, 'The plan name needs at least 2 characters.').max(30, 'The plan name can be at most 30 characters.'),
  blurb: z.string().trim().max(120, 'The short line can be at most 120 characters.'),
  features: z
    .array(z.string().trim().min(3, 'Each feature needs at least 3 characters.').max(90, 'Each feature can be at most 90 characters.'))
    .min(1, 'Add at least one feature.')
    .max(8, 'At most 8 features.'),
  visible: z.boolean(),
})

adminRouter.put('/plans/:plan', async (req, res) => {
  const { plan } = z.object({ plan: z.enum(PLAN_IDS as [PlanId, ...PlanId[]]) }).parse(req.params)
  const body = planSchema.parse(req.body)
  if (plan === 'free' && !body.visible) throw badRequest('The Free plan cannot be hidden.')
  const row = { name: body.name, blurb: body.blurb, features: body.features, is_visible: body.visible, updated_at: new Date().toISOString() }

  // Update first (the SQL seeds all three rows); insert only if the row is missing.
  const { data: updated, error } = await supabaseAdmin.from('plan_settings').update(row).eq('plan', plan).select('plan')
  if (error) {
    if (isMissingTable(error)) throw new HttpError(503, 'Plan editing is not set up yet. Run supabase/05_plans.sql in the Supabase SQL Editor first.', 'plans_not_set_up')
    throw error
  }
  if (!updated || updated.length === 0) {
    const { error: insErr } = await supabaseAdmin.from('plan_settings').insert({ plan, ...row })
    if (insErr) throw insErr
  }
  const { cards } = await loadCards()
  res.json({ card: cards.find((c) => c.id === plan) })
})

adminRouter.get('/payments', async (req, res) => {
  const q = paging.parse(req.query)
  const [from, to] = range(q)
  const { data, count: total, error } = await supabaseAdmin
    .from('payments')
    .select('id,user_id,amount_cents,currency,status,created_at', { count: 'exact' })
    .order('created_at', { ascending: false })
    .range(from, to)
  if (error) throw error
  res.json({ items: data ?? [], total: total ?? 0 })
})
