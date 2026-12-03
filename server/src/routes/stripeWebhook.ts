import type { RequestHandler } from 'express'
import type Stripe from 'stripe'
import { env } from '../config/env.js'
import { supabaseAdmin } from '../services/supabase.js'
import { resolvePlanForPrice } from '../services/plans.js'
import { getStripe } from '../services/stripe.js'

type Status = 'active' | 'trialing' | 'past_due' | 'canceled' | 'incomplete'
const STATUS: Record<string, Status> = {
  active: 'active',
  trialing: 'trialing',
  past_due: 'past_due',
  unpaid: 'past_due',
  paused: 'past_due',
  canceled: 'canceled',
  incomplete: 'incomplete',
  incomplete_expired: 'canceled',
}

const idOf = (v: unknown): string | null => (typeof v === 'string' ? v : v && typeof v === 'object' && 'id' in v ? String((v as { id: unknown }).id) : null)

async function userIdFor(customerId: string | null, metaUser?: string | null): Promise<string | null> {
  if (metaUser) return metaUser
  if (!customerId) return null
  const { data } = await supabaseAdmin.from('subscriptions').select('user_id').eq('stripe_customer_id', customerId).limit(1)
  return data?.[0]?.user_id ?? null
}

/** Copies a Stripe subscription into our `subscriptions` row. Safe to run many times (upsert on user_id). */
async function syncSubscription(sub: Stripe.Subscription) {
  const customerId = idOf(sub.customer)
  const userId = await userIdFor(customerId, sub.metadata?.user_id)
  if (!userId) return // not one of ours
  const item = sub.items.data[0]
  const plan = await resolvePlanForPrice(item?.price?.id)
  const status = STATUS[sub.status] ?? 'incomplete'
  // Unknown price => never grant a paid plan.
  const effectivePlan = plan && status !== 'canceled' ? plan : 'free'
  // Newer API versions keep the period end on the item, older ones on the subscription.
  const end = (item as unknown as { current_period_end?: number })?.current_period_end ?? (sub as unknown as { current_period_end?: number }).current_period_end
  const { error } = await supabaseAdmin.from('subscriptions').upsert(
    {
      user_id: userId,
      plan: effectivePlan,
      status,
      stripe_customer_id: customerId,
      stripe_subscription_id: sub.id,
      current_period_end: end ? new Date(end * 1000).toISOString() : null,
      cancel_at_period_end: Boolean(sub.cancel_at_period_end),
      manual_grant: false, // a real Stripe subscription replaces any plan an admin gave by hand
    },
    { onConflict: 'user_id' },
  )
  if (error) throw error
}

async function recordInvoice(inv: Stripe.Invoice, status: 'paid' | 'failed') {
  const customerId = idOf(inv.customer)
  const userId = await userIdFor(customerId)
  if (!userId || !inv.id) return
  const { data: subs } = await supabaseAdmin.from('subscriptions').select('id').eq('user_id', userId).limit(1)
  // `stripe_invoice_id` is unique, so Stripe retrying the same event can never double-count a payment.
  const { error } = await supabaseAdmin.from('payments').upsert(
    {
      user_id: userId,
      subscription_id: subs?.[0]?.id ?? null,
      stripe_invoice_id: inv.id,
      amount_cents: status === 'paid' ? inv.amount_paid : inv.amount_due,
      currency: inv.currency,
      status,
    },
    { onConflict: 'stripe_invoice_id' },
  )
  if (error) throw error
}

/** Mounted with express.raw() BEFORE express.json(): the signature is computed over the exact raw bytes. */
export const stripeWebhook: RequestHandler = async (req, res) => {
  const secret = env.STRIPE_WEBHOOK_SECRET
  if (!secret || !Buffer.isBuffer(req.body)) {
    res.status(503).json({ error: { code: 'payments_unavailable', message: 'Webhook is not configured.' } })
    return
  }
  const stripe = getStripe()
  let event: Stripe.Event
  try {
    event = stripe.webhooks.constructEvent(req.body, req.header('stripe-signature') ?? '', secret)
  } catch {
    res.status(400).json({ error: { code: 'bad_signature', message: 'Invalid signature.' } })
    return
  }

  switch (event.type) {
    case 'checkout.session.completed': {
      const s = event.data.object as Stripe.Checkout.Session
      const subId = idOf(s.subscription)
      if (subId) await syncSubscription(await stripe.subscriptions.retrieve(subId))
      break
    }
    case 'customer.subscription.created':
    case 'customer.subscription.updated':
    case 'customer.subscription.deleted':
      await syncSubscription(event.data.object as Stripe.Subscription)
      break
    case 'invoice.paid':
      await recordInvoice(event.data.object as Stripe.Invoice, 'paid')
      break
    case 'invoice.payment_failed':
      await recordInvoice(event.data.object as Stripe.Invoice, 'failed')
      break
    default:
      break // other events are acknowledged and ignored
  }
  // Errors above propagate -> 500 -> Stripe retries later. Everything is idempotent, so retries are safe.
  res.json({ received: true })
}
