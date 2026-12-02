import { supabaseAdmin } from './supabase.js'

export type Plan = 'free' | 'standard' | 'premium'

/** The plan a user is entitled to right now. Anything lapsed or unpaid counts as free. */
export async function activePlan(userId: string): Promise<Plan> {
  const { data } = await supabaseAdmin
    .from('subscriptions')
    .select('plan,status,current_period_end')
    .eq('user_id', userId)
    .maybeSingle()
  if (!data) return 'free'
  const live = data.status === 'active' || data.status === 'trialing'
  const notExpired = !data.current_period_end || new Date(data.current_period_end).getTime() > Date.now()
  return live && notExpired ? (data.plan as Plan) : 'free'
}

interface ReadCheck {
  userId: string
  isAdmin: boolean
  isOwner: boolean
  bookIsPremium: boolean
}

/** Free books: any signed-in reader. Premium books: Standard or Premium plan. Owners and admins always. */
export async function canReadBook({ userId, isAdmin, isOwner, bookIsPremium }: ReadCheck): Promise<boolean> {
  if (isAdmin || isOwner) return true
  if (!bookIsPremium) return true
  const plan = await activePlan(userId)
  return plan === 'standard' || plan === 'premium'
}
