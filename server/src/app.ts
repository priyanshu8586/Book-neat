import cors from 'cors'
import express from 'express'
import helmet from 'helmet'
import { env } from './config/env.js'
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js'
import { generalLimiter } from './middleware/rateLimit.js'
import { adminRouter } from './routes/admin.js'
import { billingRouter } from './routes/billing.js'
import { booksRouter } from './routes/books.js'
import { publicRouter } from './routes/public.js'
import { stripeWebhook } from './routes/stripeWebhook.js'
import { submissionsRouter } from './routes/submissions.js'

export function createApp() {
  const app = express()
  app.disable('x-powered-by')
  app.set('trust proxy', 1) // behind Render's proxy, so rate limits see the real client IP

  app.use(helmet())
  // Auth uses an Authorization header (no cookies), so cross-site request forgery does not apply.
  const origins = env.CLIENT_ORIGIN.split(',').map((o) => o.trim())
  app.use(
    cors({
      origin: origins,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
      allowedHeaders: ['Authorization', 'Content-Type'],
    }),
  )
  // The Stripe webhook is mounted first: it needs the raw body (before express.json()) to verify the signature, and
  // Stripe's retries must never be rate limited. Forged calls are rejected by the signature check.
  app.post('/api/stripe/webhook', express.raw({ type: 'application/json', limit: '1mb' }), stripeWebhook)

  app.use('/api', generalLimiter)

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true })
  })

  app.use(express.json({ limit: '20kb' }))
  app.use('/api', publicRouter)
  app.use('/api/billing', billingRouter)
  app.use('/api/admin', adminRouter)
  app.use('/api/books', booksRouter)
  app.use('/api/submissions', submissionsRouter)

  app.use(notFoundHandler)
  app.use(errorHandler)
  return app
}
