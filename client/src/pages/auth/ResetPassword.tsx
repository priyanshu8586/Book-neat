import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../../app/auth-context'
import { AuthShell } from '../../components/layout/AuthShell'
import { Alert, Button, Field } from '../../components/ui/Form'
import { PageFallback } from '../../components/ui/States'
import { friendlyAuthError } from '../../lib/authErrors'
import { supabase } from '../../lib/supabase'
import { validatePassword } from '../../lib/validators'

/** Landing page for the password-reset email link. Supabase signs the user in via the link first. */
export default function ResetPassword() {
  const { recovery, finishRecovery, loading } = useAuth()
  const navigate = useNavigate()
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [errors, setErrors] = useState<{ password?: string; confirm?: string }>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  if (loading) return <PageFallback />

  if (!recovery) {
    return (
      <AuthShell title="Link expired">
        <div className="grid gap-4">
          <Alert kind="error">This reset link is invalid or has expired.</Alert>
          <Link to="/forgot-password" className="font-medium text-link hover:underline">
            Request a new link
          </Link>
        </div>
      </AuthShell>
    )
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setFormError(null)
    const next = {
      password: validatePassword(password) ?? undefined,
      confirm: confirm === password ? undefined : 'Passwords do not match.',
    }
    setErrors(next)
    if (next.password || next.confirm) return

    setBusy(true)
    const { error } = await supabase.auth.updateUser({ password })
    setBusy(false)
    if (error) setFormError(friendlyAuthError(error.message))
    else {
      finishRecovery()
      navigate('/account', { replace: true })
    }
  }

  return (
    <AuthShell title="Choose a new password">
      <form onSubmit={onSubmit} noValidate className="grid gap-4">
        {formError && <Alert kind="error">{formError}</Alert>}
        <Field
          label="New password"
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={errors.password}
          hint="At least 8 characters, with a letter and a number."
        />
        <Field
          label="Confirm new password"
          type="password"
          autoComplete="new-password"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          error={errors.confirm}
        />
        <Button type="submit" loading={busy}>
          Update password
        </Button>
      </form>
    </AuthShell>
  )
}
