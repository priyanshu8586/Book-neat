import { createClient } from '@supabase/supabase-js'
import { env } from '../config/env.js'

/**
 * Service-role client: bypasses RLS. It must only be used after the route has verified who the caller is
 * and what they are allowed to do. It never leaves the server.
 */
export const supabaseAdmin = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
})
