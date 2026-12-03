import { DEFAULT_CARDS, mergeCards, type PlanCard } from '../lib/planDefaults.js'
import { supabaseAdmin } from './supabase.js'
import { planForPrice, priceIdFor, type PaidPlan } from './stripe.js'

/** Postgres/PostgREST codes for "this table does not exist" (the 05_plans.sql step was not run yet). */
export const isMissingTable = (e: { code?: string; message?: string } | null | undefined) =>
  Boolean(e && (e.code === '42P01' || e.code === 'PGRST205' || /plan_settings/.test(e.message ?? '') && /does not exist|schema cache/.test(e.message ?? '')))

/** Reads the editable plan cards. Never throws: any problem falls back to the built-in defaults. */
export async function loadCards(): Promise<{ cards: PlanCard[]; stored: boolean }> {
  try {
    const { data, error } = await supabaseAdmin.from('plan_settings').select('plan,name,blurb,features,is_visible')
    if (error || !data) return { cards: DEFAULT_CARDS, stored: false }
    return { cards: mergeCards(data), stored: data.length > 0 }
  } catch {
    return { cards: DEFAULT_CARDS, stored: false }
  }
}

/** Stripe price ids the admin created, per plan, oldest first. Never throws (errors mean "none stored"). */
export async function storedPriceIds(): Promise<Record<PaidPlan, string[]>> {
  const out: Record<PaidPlan, string[]> = { standard: [], premium: [] }
  try {
    const { data } = await supabaseAdmin.from('plan_settings').select('plan,stripe_price_ids')
    for (const r of (data ?? []) as { plan: string; stripe_price_ids: string[] | null }[]) {
      if (r.plan === 'standard' || r.plan === 'premium') out[r.plan] = r.stripe_price_ids ?? []
    }
  } catch {
    /* fall back to the environment prices */
  }
  return out
}

/** The price new subscribers pay: the newest one the admin created, else the one from the environment. */
export async function currentPriceId(plan: PaidPlan): Promise<string | undefined> {
  const ids = (await storedPriceIds())[plan]
  return ids.at(-1) ?? priceIdFor(plan)
}

/** Which plan a Stripe price belongs to, counting old admin-created prices too. Unknown prices never grant access. */
export async function resolvePlanForPrice(priceId: string | undefined | null): Promise<PaidPlan | null> {
  if (!priceId) return null
  const fromEnv = planForPrice(priceId)
  if (fromEnv) return fromEnv
  const ids = await storedPriceIds()
  if (ids.standard.includes(priceId)) return 'standard'
  if (ids.premium.includes(priceId)) return 'premium'
  return null
}
