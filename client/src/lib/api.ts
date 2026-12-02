import { supabase } from './supabase'

const API_URL = ((import.meta.env.VITE_API_URL as string | undefined) ?? 'http://localhost:4000').replace(/\/$/, '')

export class ApiError extends Error {
  status: number
  code: string
  fields: { field: string; message: string }[]
  constructor(status: number, code: string, message: string, fields: { field: string; message: string }[] = []) {
    super(message)
    this.status = status
    this.code = code
    this.fields = fields
  }
}

async function authHeader(): Promise<Record<string, string>> {
  const { data } = await supabase.auth.getSession()
  return data.session ? { Authorization: `Bearer ${data.session.access_token}` } : {}
}

/** JSON or multipart request to the Express API. Throws ApiError with a user-safe message. */
export async function api<T = unknown>(
  path: string,
  opts: { method?: string; json?: unknown; form?: FormData; auth?: boolean } = {},
): Promise<T> {
  const headers: Record<string, string> = opts.auth ? await authHeader() : {}
  let body: BodyInit | undefined
  if (opts.json !== undefined) {
    headers['Content-Type'] = 'application/json'
    body = JSON.stringify(opts.json)
  } else if (opts.form) {
    body = opts.form // the browser sets the multipart boundary itself
  }

  let res: Response
  try {
    res = await fetch(`${API_URL}/api${path}`, { method: opts.method ?? (body ? 'POST' : 'GET'), headers, body })
  } catch {
    throw new ApiError(0, 'network', 'Could not reach the server. Check your connection and try again.')
  }

  if (res.status === 204) return undefined as T
  const payload = (await res.json().catch(() => null)) as
    | { error?: { code?: string; message?: string; fields?: { field: string; message: string }[] } }
    | null
  if (!res.ok) {
    const e = payload?.error
    throw new ApiError(res.status, e?.code ?? 'error', e?.message ?? 'Something went wrong. Please try again.', e?.fields)
  }
  return payload as T
}

/** First field-level message if the server returned validation details, else the general message. */
export function errorText(e: unknown): string {
  if (e instanceof ApiError) return e.fields[0]?.message ?? e.message
  return 'Something went wrong. Please try again.'
}
