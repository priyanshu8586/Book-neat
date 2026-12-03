/**
 * Password-reset safety. Supabase signs a person in when they open the reset link from their email. Without this,
 * that sign-in would work like a normal login: they could skip choosing a new password and use the account
 * (also from another tab). While this flag is set the app treats the visitor as signed out, except on the
 * "Choose a new password" page. The flag lives in localStorage so every tab sees it.
 */
const KEY = 'booknest.recovery'

export function isRecovering(): boolean {
  try {
    return localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

export function startRecovery(): void {
  try {
    localStorage.setItem(KEY, '1')
  } catch {
    /* storage blocked: the in-memory state in AuthProvider still protects this tab */
  }
}

export function endRecovery(): void {
  try {
    localStorage.removeItem(KEY)
  } catch {
    /* ignore */
  }
}

export const RECOVERY_KEY = KEY

/** Must run before the Supabase client starts, because the client removes the link details from the address bar. */
export function markRecoveryFromUrl(): void {
  if (typeof window === 'undefined') return
  const link = `${window.location.hash}&${window.location.search}`
  if (/(^|[#&?])type=recovery(&|$)/.test(link)) startRecovery()
}
