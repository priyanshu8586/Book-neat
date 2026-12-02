import Stripe from 'stripe'
import { env } from '../config/env.js'
import { HttpError } from '../lib/errors.js'

export type PaidPlan = 'standard' | 'premium'

let client: Stripe | null = null

/** True only when a TEST-mode secret key is configured. Live keys are refused on purpose (this build is test mode only). */
export function stripeConfigured(): boolean {
  return Boolean(env.STRIPE_SECRET_KEY && /^(sk|rk)_test_/.test(env.STRIPE_SECRET_KEY))
}

export function getStripe(): Stripe {
  if (!stripeConfigured()) {
    throw new HttpError(503, 'Payments are not configured yet. Add Stripe TEST keys to server/.env.', 'payments_unavailable')
  }
  client ??= new Stripe(env.STRIPE_SECRET_KEY!)
  return client
}

export const priceIdFor = (plan: PaidPlan) => (plan === 'standard' ? env.STRIPE_PRICE_STANDARD : env.STRIPE_PRICE_PREMIUM)

/** Which of our plans a Stripe price id belongs to (null when unknown, so unknown prices never grant access). */
export function planForPrice(priceId: string | undefined | null): PaidPlan | null {
  if (!priceId) return null
  if (priceId === env.STRIPE_PRICE_STANDARD) return 'standard'
  if (priceId === env.STRIPE_PRICE_PREMIUM) return 'premium'
  return null
}
