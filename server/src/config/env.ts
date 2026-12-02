import 'dotenv/config'
import { z } from 'zod'

const schema = z.object({
  PORT: z.coerce.number().int().positive().default(4000),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  // One origin, or several separated by commas (the first one is used for Stripe return links).
  CLIENT_ORIGIN: z
    .string()
    .min(1)
    .refine((v) => v.split(',').every((o) => z.url().safeParse(o.trim()).success), 'must be a URL, or several URLs separated by commas'),
  SUPABASE_URL: z.string().url(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
  // Payments (TEST mode only). Optional: without them the plans page says "Not available yet".
  STRIPE_SECRET_KEY: z.string().optional(),
  STRIPE_WEBHOOK_SECRET: z.string().optional(),
  STRIPE_PRICE_STANDARD: z.string().optional(),
  STRIPE_PRICE_PREMIUM: z.string().optional(),
})

const parsed = schema.safeParse(process.env)
if (!parsed.success) {
  // Print only variable names and the problem, never values (they may be secrets).
  const problems = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n')
  console.error(`Invalid or missing environment variables:\n${problems}\nCopy server/.env.example to server/.env and fill it in.`)
  process.exit(1)
}

export const env = parsed.data
export const isProd = env.NODE_ENV === 'production'
