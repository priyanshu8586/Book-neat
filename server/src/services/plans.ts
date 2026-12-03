import { DEFAULT_CARDS, mergeCards, type PlanCard } from '../lib/planDefaults.js'
import { supabaseAdmin } from './supabase.js'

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
