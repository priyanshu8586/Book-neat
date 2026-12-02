import { Camera, ShieldCheck } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '../app/auth-context'
import { Alert, Button, Field } from '../components/ui/Form'
import { friendlyAuthError } from '../lib/authErrors'
import { errorText } from '../lib/api'
import { effectivePlan, getMySubscription, openBillingPortal } from '../lib/billing'
import { useAsync } from '../lib/useAsync'
import { supabase } from '../lib/supabase'
import { validateAvatar, validateName, validatePassword } from '../lib/validators'

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-3xl border border-line bg-surface p-6 shadow-card sm:p-8">
      <h2 className="font-display text-xl font-semibold text-ink">{title}</h2>
      <div className="mt-5">{children}</div>
    </section>
  )
}


const PLAN_NAME = { free: 'Free', standard: 'Standard', premium: 'Premium' } as const

function BillingCard() {
  const { user } = useAuth()
  const [params] = useSearchParams()
  const justPaid = params.get('billing') === 'success'
  const [version, setVersion] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { data, loading, error: loadError } = useAsync(() => (user ? getMySubscription(user.id) : Promise.resolve(null)), `billing:${user?.id}:${version}`)
  const plan = effectivePlan(data)

  // The plan is updated by Stripe's webhook, which can arrive a few seconds after the redirect: check again briefly.
  useEffect(() => {
    if (!justPaid || plan !== 'free' || version >= 8) return
    const t = window.setTimeout(() => setVersion((v) => v + 1), 1500)
    return () => window.clearTimeout(t)
  }, [justPaid, plan, version])

  async function manage() {
    setBusy(true)
    setError(null)
    try {
      await openBillingPortal()
    } catch (e) {
      setError(errorText(e))
      setBusy(false)
    }
  }

  return (
    <Card title="Plan and billing">
      <div className="grid gap-4" aria-live="polite">
        {justPaid && plan !== 'free' && <Alert kind="success">Thank you! Your {PLAN_NAME[plan]} plan is active.</Alert>}
        {justPaid && plan === 'free' && <Alert kind="success">Payment received. Your plan is being activated; this page updates by itself in a few seconds.</Alert>}
        {error && <Alert kind="error">{error}</Alert>}
        {loadError && <Alert kind="error">{loadError}</Alert>}
        <p className="text-ink">
          Current plan: <strong>{loading && !data ? '…' : PLAN_NAME[plan]}</strong>
          {data && plan !== 'free' && data.current_period_end && (
            <span className="block text-sm text-muted">
              {data.cancel_at_period_end ? 'Ends' : 'Renews'} on {new Date(data.current_period_end).toLocaleDateString()}
              {data.cancel_at_period_end ? ' (cancelled, no further charges)' : ''}
            </span>
          )}
          {data?.status === 'past_due' && <span className="block text-sm text-red-500">Your last payment failed. Update your card in Manage billing.</span>}
        </p>
        <div className="flex flex-wrap gap-3">
          {data?.stripe_customer_id && <Button type="button" loading={busy} onClick={() => void manage()}>Manage billing</Button>}
          {!loading && plan === 'free' && <Link to="/plans" className="inline-flex items-center rounded-full bg-primary px-6 py-2.5 text-sm font-semibold text-white hover:opacity-90">View plans</Link>}
        </div>
      </div>
    </Card>
  )
}

function ProfileCard() {
  const { user, profile, refreshProfile } = useAuth()
  const [name, setName] = useState(profile?.full_name ?? '')
  const [nameError, setNameError] = useState<string | null>(null)
  const [status, setStatus] = useState<{ kind: 'error' | 'success'; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  async function saveName(e: FormEvent) {
    e.preventDefault()
    if (!user || busy) return
    const invalid = validateName(name)
    setNameError(invalid)
    if (invalid) return
    setBusy(true)
    setStatus(null)
    const { error } = await supabase.from('profiles').update({ full_name: name.trim() }).eq('id', user.id)
    setBusy(false)
    if (error) setStatus({ kind: 'error', text: 'Could not save your name. Please try again.' })
    else {
      setStatus({ kind: 'success', text: 'Profile updated.' })
      await refreshProfile()
    }
  }

  async function uploadAvatar(file: File) {
    if (!user) return
    const problem = validateAvatar(file)
    if (problem) {
      setStatus({ kind: 'error', text: problem })
      return
    }
    setBusy(true)
    setStatus(null)
    const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg'
    // Path starts with the user's id: the storage policy only lets you write inside your own folder.
    const path = `${user.id}/avatar-${Date.now()}.${ext}`
    const { error: upErr } = await supabase.storage.from('avatars').upload(path, file, { contentType: file.type })
    if (upErr) {
      setBusy(false)
      setStatus({ kind: 'error', text: 'Upload failed. Please try again.' })
      return
    }
    const url = supabase.storage.from('avatars').getPublicUrl(path).data.publicUrl
    const { error } = await supabase.from('profiles').update({ avatar_url: url }).eq('id', user.id)
    setBusy(false)
    if (error) setStatus({ kind: 'error', text: 'Photo uploaded but the profile could not be updated.' })
    else {
      setStatus({ kind: 'success', text: 'Profile photo updated.' })
      await refreshProfile()
    }
  }

  const initial = (profile?.full_name || user?.email || '?').charAt(0).toUpperCase()

  return (
    <Card title="Profile">
      <div className="flex items-center gap-5">
        <div className="relative">
          {profile?.avatar_url ? (
            <img src={profile.avatar_url} alt="Your profile" className="h-20 w-20 rounded-full object-cover" />
          ) : (
            <span className="grid h-20 w-20 place-items-center rounded-full bg-primary/15 font-display text-3xl font-semibold text-link">
              {initial}
            </span>
          )}
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={busy}
            aria-label="Change profile photo"
            className="absolute -bottom-1 -right-1 grid h-8 w-8 place-items-center rounded-full bg-primary text-white shadow-card disabled:opacity-60"
          >
            <Camera size={15} />
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) void uploadAvatar(f)
              e.target.value = ''
            }}
          />
        </div>
        <div className="min-w-0 text-sm">
          <p className="truncate font-medium text-ink">{user?.email}</p>
          <p className="mt-1 flex items-center gap-1.5 text-muted">
            <ShieldCheck size={15} className={user?.email_confirmed_at ? 'text-emerald-500' : 'text-amber-500'} aria-hidden />
            {user?.email_confirmed_at ? 'Email verified' : 'Email not verified'}
          </p>
        </div>
      </div>

      <form onSubmit={saveName} noValidate className="mt-6 grid gap-4">
        {status && <Alert kind={status.kind}>{status.text}</Alert>}
        <Field label="Full name" value={name} onChange={(e) => setName(e.target.value)} error={nameError} maxLength={120} />
        <div>
          <Button type="submit" loading={busy}>
            Save changes
          </Button>
        </div>
      </form>
    </Card>
  )
}

function PasswordCard() {
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [errors, setErrors] = useState<{ password?: string; confirm?: string }>({})
  const [status, setStatus] = useState<{ kind: 'error' | 'success'; text: string } | null>(null)
  const [busy, setBusy] = useState(false)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setStatus(null)
    const next = {
      password: validatePassword(password) ?? undefined,
      confirm: confirm === password ? undefined : 'Passwords do not match.',
    }
    setErrors(next)
    if (next.password || next.confirm) return
    setBusy(true)
    const { error } = await supabase.auth.updateUser({ password })
    setBusy(false)
    if (error) setStatus({ kind: 'error', text: friendlyAuthError(error.message) })
    else {
      setStatus({ kind: 'success', text: 'Password changed.' })
      setPassword('')
      setConfirm('')
    }
  }

  return (
    <Card title="Password">
      <form onSubmit={onSubmit} noValidate className="grid gap-4">
        {status && <Alert kind={status.kind}>{status.text}</Alert>}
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
        <div>
          <Button type="submit" loading={busy}>
            Change password
          </Button>
        </div>
      </form>
    </Card>
  )
}

export default function Account() {
  const { profile } = useAuth()
  return (
    <div className="mx-auto max-w-2xl px-4 pt-12 sm:px-6">
      <h1 className="font-display text-4xl font-semibold text-ink">Account</h1>
      <p className="mt-2 text-muted">Manage your profile, plan and password.</p>
      <div className="mt-8 grid gap-6">
        {/* key forces the form to pick up the loaded profile name */}
        <ProfileCard key={profile?.id ?? 'none'} />
        <BillingCard />
        <PasswordCard />
      </div>
    </div>
  )
}
