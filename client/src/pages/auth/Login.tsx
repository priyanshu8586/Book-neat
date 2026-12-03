import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../app/auth-context'
import { AuthShell } from '../../components/layout/AuthShell'
import { Alert, Button, Field } from '../../components/ui/Form'
import { friendlyAuthError } from '../../lib/authErrors'
import { supabase, supabaseConfigured } from '../../lib/supabase'
import { validateEmail } from '../../lib/validators'

export default function Login() {
  const { finishRecovery } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [needsVerify, setNeedsVerify] = useState(false)
  const [info, setInfo] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setInfo(null)
    setFormError(null)
    setNeedsVerify(false)
    const next = {
      email: validateEmail(email) ?? undefined,
      password: password ? undefined : 'Enter your password.',
    }
    setErrors(next)
    if (next.email || next.password) return
    if (!supabaseConfigured) {
      setFormError('Supabase is not configured yet. Fill in client/.env first.')
      return
    }

    setBusy(true)
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    setBusy(false)
    // On success the AuthProvider picks up the session and RedirectIfAuthed navigates away.
    if (!error) finishRecovery() // a real password login ends any half-used reset link
    if (error) {
      setFormError(friendlyAuthError(error.message))
      setNeedsVerify(error.message.toLowerCase().includes('email not confirmed'))
    }
  }

  async function resend() {
    setBusy(true)
    const { error } = await supabase.auth.resend({ type: 'signup', email: email.trim() })
    setBusy(false)
    if (error) setFormError(friendlyAuthError(error.message))
    else setInfo('Verification email sent. Check your inbox (and spam folder).')
  }

  return (
    <AuthShell
      title="Welcome back"
      subtitle="Log in to continue reading."
      footer={
        <>
          New to BookNest?{' '}
          <Link to="/register" className="font-medium text-link hover:underline">
            Create an account
          </Link>
        </>
      }
    >
      <form onSubmit={onSubmit} noValidate className="grid gap-4">
        {formError && <Alert kind="error">{formError}</Alert>}
        {info && <Alert kind="success">{info}</Alert>}
        <Field
          label="Email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={errors.email}
        />
        <Field
          label="Password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={errors.password}
        />
        <div className="text-right">
          <Link to="/forgot-password" className="text-sm font-medium text-link hover:underline">
            Forgot password?
          </Link>
        </div>
        <Button type="submit" loading={busy}>
          Log in
        </Button>
        {needsVerify && (
          <Button type="button" variant="ghost" onClick={resend} loading={busy}>
            Resend verification email
          </Button>
        )}
      </form>
    </AuthShell>
  )
}
