import { Router } from 'express'
import { z } from 'zod'
import { env } from '../config/env.js'
import { badRequest, conflict, HttpError } from '../lib/errors.js'
import { requireAuth } from '../middleware/auth.js'
import { rateLimit } from 'express-rate-limit'
import { supabaseAdmin } from '../services/supabase.js'
import { currentPriceId, loadCards } from '../services/plans.js'
import { getStripe, stripeConfigured, type PaidPlan } from '../services/stripe.js'

export const billingRouter = Router()

const billingLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: { code: 'rate_limited', message: 'Too many billing requests. Please try again later.' } },
})

const returnBase = () => env.CLIENT_ORIGIN.split(',')[0].trim().replace(/\/$/, '')

// ---- Plans (public): which plans can actually be bought, with the real price from Stripe ----------
export interface PriceInfo {
  label: string
  /** In whole currency units, e.g. 4.99 */
  amount: number
  currency: string
  interval: string
}
const priceCache = new Map<string, { at: number; info: PriceInfo | null }>()
export async function priceInfo(plan: PaidPlan): Promise<PriceInfo | null> {
  const id = await currentPriceId(plan)
  if (!id || !stripeConfigured()) return null
  const hit = priceCache.get(id)
  if (hit && Date.now() - hit.at < 10 * 60 * 1000) return hit.info
  let info: PriceInfo | null = null
  try {
    const p = await getStripe().prices.retrieve(id)
    if (p.unit_amount !== null && p.recurring) {
      const label = `${new Intl.NumberFormat('en-US', { style: 'currency', currency: p.currency.toUpperCase() }).format(p.unit_amount / 100)} / ${p.recurring.interval}`
      info = { label, amount: p.unit_amount / 100, currency: p.currency, interval: p.recurring.interval }
    }
  } catch {
    info = null
  }
  priceCache.set(id, { at: Date.now(), info })
  return info
}
export const priceLabel = async (plan: PaidPlan): Promise<string | null> => (await priceInfo(plan))?.label ?? null

billingRouter.get('/plans', async (_req, res) => {
  const [standard, premium, { cards }] = await Promise.all([priceLabel('standard'), priceLabel('premium'), loadCards()])
  const visible = (id: PaidPlan) => cards.find((c) => c.id === id)?.visible !== false
  res.json({
    testMode: true,
    // A plan can be bought only when Stripe has a price for it AND the admin has not hidden it.
    available: { standard: Boolean(standard) && visible('standard'), premium: Boolean(premium) && visible('premium') },
    prices: { standard, premium },
    cards,
  })
})

// ---- Checkout --------------------------------------------------------------------------------------
const checkoutSchema = z.object({ plan: z.enum(['standard', 'premium']) })

billingRouter.post('/checkout', requireAuth, billingLimiter, async (req, res) => {
  const { plan } = checkoutSchema.parse(req.body)
  const user = req.user!
  const stripe = getStripe()
  const price = await currentPriceId(plan)
  if (!price) throw new HttpError(503, 'This plan is not available yet.', 'payments_unavailable')
  const { cards } = await loadCards()
  if (cards.find((c) => c.id === plan)?.visible === false) {
    throw new HttpError(503, 'This plan is not available right now.', 'payments_unavailable')
  }

  const { data: rows, error } = await supabaseAdmin
    .from('subscriptions')
    .select('plan,status,stripe_customer_id,stripe_subscription_id')
    .eq('user_id', user.id)
    .limit(1)
  if (error) throw error
  const sub = rows?.[0]
  // Already paying: changing plans goes through the billing portal, so nobody is charged twice.
  if (sub?.stripe_subscription_id && sub.plan !== 'free' && ['active', 'trialing', 'past_due'].includes(sub.status)) {
    throw conflict('You already have a subscription. Use "Manage billing" to change or cancel it.')
  }

  let customerId = sub?.stripe_customer_id ?? null
  if (!customerId) {
    const customer = await stripe.customers.create({ email: user.email, metadata: { user_id: user.id } })
    customerId = customer.id
    const { error: saveErr } = await supabaseAdmin
      .from('subscriptions')
      .upsert({ user_id: user.id, stripe_customer_id: customerId }, { onConflict: 'user_id' })
    if (saveErr) throw saveErr
  }

  const session = await stripe.checkout.sessions.create({
    mode: 'subscription',
    customer: customerId,
    line_items: [{ price, quantity: 1 }],
    client_reference_id: user.id,
    metadata: { user_id: user.id, plan },
    subscription_data: { metadata: { user_id: user.id, plan } },
    success_url: `${returnBase()}/account?billing=success`,
    cancel_url: `${returnBase()}/plans?billing=cancelled`,
  })
  if (!session.url) throw new Error('Stripe returned no checkout URL')
  res.json({ url: session.url })
})

// ---- Billing portal (change plan, update card, cancel, invoices) ------------------------------------
billingRouter.post('/portal', requireAuth, billingLimiter, async (req, res) => {
  const user = req.user!
  const { data: rows, error } = await supabaseAdmin.from('subscriptions').select('stripe_customer_id').eq('user_id', user.id).limit(1)
  if (error) throw error
  const customerId = rows?.[0]?.stripe_customer_id
  if (!customerId) throw badRequest('You do not have a billing account yet. Choose a plan first.')
  const session = await getStripe().billingPortal.sessions.create({ customer: customerId, return_url: `${returnBase()}/account` })
  res.json({ url: session.url })
})
