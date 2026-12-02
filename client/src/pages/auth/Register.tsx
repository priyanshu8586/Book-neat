import { MailCheck } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { AuthShell } from '../../components/layout/AuthShell'
import { Alert, Button, Field } from '../../components/ui/Form'
import { friendlyAuthError } from '../../lib/authErrors'
import { supabase, supabaseConfigured } from '../../lib/supabase'
import { validateEmail, validateName, validatePassword } from '../../lib/validators'

export default function Register() {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [errors, setErrors] = useState<Record<string, string | undefined>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [sentTo, setSentTo] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setFormError(null)
    const next = {
      name: validateName(name) ?? undefined,
      email: validateEmail(email) ?? undefined,
      password: validatePassword(password) ?? undefined,
      confirm: confirm === password ? undefined : 'Passwords do not match.',
    }
    setErrors(next)
    if (Object.values(next).some(Boolean)) return
    if (!supabaseConfigured) {
      setFormError('Supabase is not configured yet. Fill in client/.env first.')
      return
    }

    setBusy(true)
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        data: { full_name: name.trim() },
        emailRedirectTo: `${window.location.origin}/login`,
      },
    })
    setBusy(false)

    if (error) {
      setFormError(friendlyAuthError(error.message))
      return
    }
    // With email confirmation on, Supabase returns no session. An empty identities list means the
    // address already has an account (Supabase hides that on purpose).
    if (data.user && data.user.identities?.length === 0) {
      setFormError('An account with this email already exists. Try logging in instead.')
      return
    }
    if (!data.session) setSentTo(email.trim())
    // If a session exists (confirmation disabled in Supabase) the route guard redirects automatically.
  }

  if (sentTo) {
    return (
      <AuthShell title="Check your email">
        <div className="grid justify-items-center gap-4 text-center">
          <span className="grid h-14 w-14 place-items-center rounded-full bg-primary/15 text-primary">
            <MailCheck size={28} aria-hidden />
          </span>
          <p className="text-muted">
            We sent a verification link to <strong className="text-ink">{sentTo}</strong>. Open it to activate your
            account, then log in.
          </p>
          <Link to="/login" className="font-medium text-link hover:underline">
            Go to log in
          </Link>
        </div>
      </AuthShell>
    )
  }

  return (
    <AuthShell
      title="Create your account"
      subtitle="Free to join. Start reading in a minute."
      footer={
        <>
          Already have an account?{' '}
          <Link to="/login" className="font-medium text-link hover:underline">
            Log in
          </Link>
        </>
      }
    >
      <form onSubmit={onSubmit} noValidate className="grid gap-4">
        {formError && <Alert kind="error">{formError}</Alert>}
        <Field label="Full name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} error={errors.name} maxLength={120} />
        <Field label="Email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} error={errors.email} />
        <Field
          label="Password"
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={errors.password}
          hint="At least 8 characters, with a letter and a number."
        />
        <Field
          label="Confirm password"
          type="password"
          autoComplete="new-password"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          error={errors.confirm}
        />
        <Button type="submit" loading={busy}>
          Create account
        </Button>
      </form>
    </AuthShell>
  )
}
