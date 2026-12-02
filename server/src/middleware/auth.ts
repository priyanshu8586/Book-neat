import type { Request, RequestHandler } from 'express'
import { forbidden, unauthorized } from '../lib/errors.js'
import { supabaseAdmin } from '../services/supabase.js'

export type Role = 'reader' | 'author' | 'admin'

export interface AuthUser {
  id: string
  email: string | undefined
  role: Role
  status: 'active' | 'suspended'
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser
    }
  }
}

/**
 * Verifies the Supabase access token from "Authorization: Bearer <jwt>" and loads the caller's role
 * from the database. The role is never read from the token or the request body.
 */
async function authenticate(req: Request): Promise<AuthUser | null> {
  const header = req.header('authorization') ?? ''
  const match = /^Bearer (.+)$/.exec(header)
  if (!match) return null

  const { data, error } = await supabaseAdmin.auth.getUser(match[1])
  if (error || !data.user) return null

  const { data: profile } = await supabaseAdmin
    .from('profiles')
    .select('role,status')
    .eq('id', data.user.id)
    .maybeSingle()
  if (!profile) return null

  return {
    id: data.user.id,
    email: data.user.email,
    role: profile.role as Role,
    status: profile.status as 'active' | 'suspended',
  }
}

export const requireAuth: RequestHandler = async (req, _res, next) => {
  const user = await authenticate(req)
  if (!user) throw unauthorized()
  if (user.status !== 'active') throw forbidden('This account is suspended.')
  req.user = user
  next()
}

/** Attaches req.user when a valid token is present, but lets anonymous visitors through. */
export const optionalAuth: RequestHandler = async (req, _res, next) => {
  const user = await authenticate(req)
  if (user && user.status === 'active') req.user = user
  next()
}

export const requireRole =
  (...roles: Role[]): RequestHandler =>
  (req, _res, next) => {
    if (!req.user) throw unauthorized()
    if (!roles.includes(req.user.role)) throw forbidden()
    next()
  }
