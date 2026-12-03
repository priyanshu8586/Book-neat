import type { PlanCardData } from './billing'
import { api } from './api'

export interface Paged<T> {
  items: T[]
  total: number
}

const qs = (o: Record<string, string | number | undefined>) => {
  const p = new URLSearchParams()
  for (const [k, v] of Object.entries(o)) if (v !== undefined && v !== '') p.set(k, String(v))
  const s = p.toString()
  return s ? `?${s}` : ''
}

export const adminGet = <T>(path: string, params: Record<string, string | number | undefined> = {}) =>
  api<T>(`/admin${path}${qs(params)}`, { auth: true })
export const adminSend = <T = unknown>(method: 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, json?: unknown) =>
  api<T>(`/admin${path}`, { method, json, auth: true })

export interface Stats {
  users: number
  authors: number
  publishedBooks: number
  pendingReviews: number
  openReports: number
  paidSubscriptions: number
}
export interface ReviewItem {
  id: string
  title: string
  description: string
  cover_path: string | null
  file_format: string | null
  language: string
  is_premium: boolean
  license_type: string
  copyright_notice: string
  authors: { display_name: string; verified: boolean } | null
  submission: { rights_confirmed: boolean; submitted_at: string } | null
}
export interface AdminBook {
  id: string
  title: string
  slug: string
  status: 'draft' | 'pending' | 'published' | 'rejected' | 'archived'
  is_featured: boolean
  is_premium: boolean
  file_format: string | null
  view_count: number
  authors: { display_name: string } | null
}
export interface AdminCategory {
  id: string
  name: string
  slug: string
  description: string | null
  bookCount: number
}
export interface AdminReport {
  id: string
  reporter_name: string
  reporter_email: string
  details: string
  status: 'open' | 'reviewing' | 'resolved' | 'dismissed'
  created_at: string
  books: { title: string; slug: string; status: string } | null
}
export interface AdminUser {
  id: string
  full_name: string
  email: string | null
  role: 'reader' | 'author' | 'admin'
  status: 'active' | 'suspended'
  created_at: string
}
export interface AdminAuthor {
  id: string
  display_name: string
  verified: boolean
  bookCount: number
}
export interface AdminPlans {
  cards: PlanCardData[]
  /** False until the 05_plans.sql step has been run (cards then show the built-in defaults). */
  stored: boolean
  prices: { free: string; standard: string | null; premium: string | null }
  /** Whole currency units of the current price, to pre-fill the price box. */
  amounts: { standard: number | null; premium: number | null }
}
export interface AdminSub {
  id: string
  user_id: string
  user_name: string
  plan: string
  status: string
  current_period_end: string | null
  cancel_at_period_end: boolean
  manual_grant: boolean
  stripe_managed: boolean
}
