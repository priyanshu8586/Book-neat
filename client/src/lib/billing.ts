import { api } from './api'
import { supabase } from './supabase'

export type PlanId = 'free' | 'standard' | 'premium'

export interface PlansInfo {
  testMode: boolean
  available: { standard: boolean; premium: boolean }
  prices: { standard: string | null; premium: string | null }
}

export interface MySubscription {
  plan: PlanId
  status: 'active' | 'trialing' | 'past_due' | 'canceled' | 'incomplete'
  current_period_end: string | null
  cancel_at_period_end: boolean
  stripe_customer_id: string | null
}

export const getPlans = () => api<PlansInfo>('/billing/plans')

/** Sends the browser to Stripe Checkout. The price is chosen by the server from the plan name, never by the client. */
export async function startCheckout(plan: 'standard' | 'premium') {
  const { url } = await api<{ url: string }>('/billing/checkout', { method: 'POST', json: { plan }, auth: true })
  window.location.assign(url)
}

export async function openBillingPortal() {
  const { url } = await api<{ url: string }>('/billing/portal', { method: 'POST', json: {}, auth: true })
  window.location.assign(url)
}

/** Reads the signed-in user's own subscription row (RLS only lets you see your own). */
export async function getMySubscription(userId: string): Promise<MySubscription | null> {
  const { data, error } = await supabase
    .from('subscriptions')
    .select('plan,status,current_period_end,cancel_at_period_end,stripe_customer_id')
    .eq('user_id', userId)
    .limit(1)
  if (error) throw new Error(error.message)
  return (data?.[0] as MySubscription | undefined) ?? null
}

/** The plan the user actually has right now (lapsed or unpaid counts as free), mirroring the server rule. */
export function effectivePlan(s: MySubscription | null): PlanId {
  if (!s) return 'free'
  const live = s.status === 'active' || s.status === 'trialing'
  const unexpired = !s.current_period_end || new Date(s.current_period_end).getTime() > Date.now()
  return live && unexpired ? s.plan : 'free'
}
