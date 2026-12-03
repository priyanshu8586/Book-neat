import { createClient } from '@supabase/supabase-js'
import { markRecoveryFromUrl } from './recovery'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

/** False until the developer fills in client/.env. Pages show a setup notice instead of crashing. */
export const supabaseConfigured = Boolean(url && anonKey)

// Only the public anon key is ever used in the browser. RLS protects the data.
// When unconfigured, every request gets an immediate 400 instead of going to a made-up address. A resolved
// 4xx response is not retried by the client library (a network error would be, with backoff), so pages show
// the "Connect Supabase" notice at once.
const unconfiguredFetch: typeof fetch = async () =>
  new Response(JSON.stringify({ message: 'Supabase is not configured (missing client/.env)' }), {
    status: 400,
    headers: { 'Content-Type': 'application/json' },
  })

// A password-reset link must be noticed before the client reads (and clears) the address bar.
markRecoveryFromUrl()

export const supabase = createClient(url ?? 'http://localhost:54321', anonKey ?? 'missing-anon-key', {
  global: supabaseConfigured ? {} : { fetch: unconfiguredFetch },
})
