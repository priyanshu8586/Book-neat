/** Turn Supabase auth errors into short, safe, user-facing messages. */
export function friendlyAuthError(message: string): string {
  const m = message.toLowerCase()
  if (m.includes('invalid login credentials')) return 'Incorrect email or password.'
  if (m.includes('email not confirmed')) return 'Please verify your email first. Check your inbox for the link.'
  if (m.includes('rate limit') || m.includes('too many')) return 'Too many attempts. Please wait a few minutes and try again.'
  if (m.includes('password') && m.includes('weak')) return 'That password is too weak. Try a longer one.'
  if (m.includes('same password') || m.includes('different from the old')) return 'Choose a password you have not used before.'
  if (m.includes('failed to fetch') || m.includes('network')) return 'Network problem. Check your connection and try again.'
  return 'Something went wrong. Please try again.'
}
