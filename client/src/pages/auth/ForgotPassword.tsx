import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { AuthShell } from '../../components/layout/AuthShell'
import { Alert, Button, Field } from '../../components/ui/Form'
import { friendlyAuthError } from '../../lib/authErrors'
import { supabase, supabaseConfigured } from '../../lib/supabase'
import { validateEmail } from '../../lib/validators'

export default function ForgotPassword() {
  const [email, setEmail] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [fieldError, setFieldError] = useState<string | null>(null)
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setError(null)
    const invalid = validateEmail(email)
    setFieldError(invalid)
    if (invalid) return
    if (!supabaseConfigured) {
      setError('Supabase is not configured yet. Fill in client/.env first.')
      return
    }
    setBusy(true)
    const { error: err } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/reset-password`,
    })
    setBusy(false)
    if (err) setError(friendlyAuthError(err.message))
    else setSent(true) // same message whether or not the account exists
  }

  return (
    <AuthShell
      title="Forgot your password?"
      subtitle="Enter your email and we'll send you a reset link."
      footer={
        <Link to="/login" className="font-medium text-link hover:underline">
          Back to log in
        </Link>
      }
    >
      {sent ? (
        <Alert kind="success">
          If an account exists for <strong>{email.trim()}</strong>, a reset link is on its way. It can take a minute to arrive.
        </Alert>
      ) : (
        <form onSubmit={onSubmit} noValidate className="grid gap-4">
          {error && <Alert kind="error">{error}</Alert>}
          <Field label="Email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} error={fieldError} />
          <Button type="submit" loading={busy}>
            Send reset link
          </Button>
        </form>
      )}
    </AuthShell>
  )
}
