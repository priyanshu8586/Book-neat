import { rateLimit } from 'express-rate-limit'

function limiter(windowMs: number, limit: number, message: string) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: { code: 'rate_limited', message } },
  })
}

const MIN = 60 * 1000
const HOUR = 60 * MIN

/** Applied to every /api request. */
export const generalLimiter = limiter(15 * MIN, 300, 'Too many requests. Please slow down and try again shortly.')
/** Public forms (contact, newsletter, copyright report). */
export const formLimiter = limiter(HOUR, 8, 'You have sent several messages recently. Please try again later.')
/** File uploads. */
export const uploadLimiter = limiter(HOUR, 30, 'Upload limit reached. Please try again later.')
/** Signed read URLs and view tracking. */
export const readLimiter = limiter(15 * MIN, 120, 'Too many requests. Please slow down.')
/** Submitting books for review. */
export const submitLimiter = limiter(HOUR, 20, 'Submission limit reached. Please try again later.')
