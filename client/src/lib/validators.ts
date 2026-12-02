// Client-side checks are for friendly feedback only. Supabase and the database enforce the real rules.

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/

export function validateEmail(email: string): string | null {
  const v = email.trim()
  if (!v) return 'Enter your email address.'
  if (v.length > 254 || !EMAIL_RE.test(v)) return 'Enter a valid email address.'
  return null
}

export function validatePassword(password: string): string | null {
  if (password.length < 8) return 'Use at least 8 characters.'
  if (password.length > 72) return 'Use 72 characters or fewer.'
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) return 'Include at least one letter and one number.'
  return null
}

export function validateName(name: string): string | null {
  const v = name.trim()
  if (v.length < 2) return 'Enter your name (at least 2 characters).'
  if (v.length > 120) return 'Name is too long.'
  return null
}

export const AVATAR_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const
export const AVATAR_MAX_BYTES = 1024 * 1024

export function validateAvatar(file: File): string | null {
  if (!(AVATAR_TYPES as readonly string[]).includes(file.type)) return 'Use a JPG, PNG or WebP image.'
  if (file.size > AVATAR_MAX_BYTES) return 'The image must be 1 MB or smaller.'
  return null
}
