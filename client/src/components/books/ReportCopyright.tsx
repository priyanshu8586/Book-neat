import { Flag } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useAuth } from '../../app/auth-context'
import { api, errorText } from '../../lib/api'
import { validateEmail, validateName } from '../../lib/validators'
import { Alert, Button, Field } from '../ui/Form'
import { Honeypot } from '../ui/Honeypot'

export function ReportCopyright({ bookId, title }: { bookId: string; title: string }) {
  const { user, profile } = useAuth()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState(profile?.full_name ?? '')
  const [email, setEmail] = useState(user?.email ?? '')
  const [details, setDetails] = useState('')
  const [website, setWebsite] = useState('')
  const [errors, setErrors] = useState<Record<string, string | undefined>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setFormError(null)
    const next = {
      name: validateName(name) ?? undefined,
      email: validateEmail(email) ?? undefined,
      details: details.trim().length < 20 ? 'Please describe the concern in at least 20 characters.' : undefined,
    }
    setErrors(next)
    if (Object.values(next).some(Boolean)) return

    setBusy(true)
    try {
      // auth: true attaches the token when signed in so the report is linked to the account.
      await api('/copyright-report', { auth: true, json: { bookId, name, email, details, website } })
      setSent(true)
    } catch (err) {
      setFormError(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mt-10 border-t border-line pt-6">
      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex items-center gap-2 text-sm font-medium text-muted hover:text-ink"
        >
          <Flag size={15} aria-hidden /> Report a copyright concern
        </button>
      ) : sent ? (
        <Alert kind="success">Thank you. Our team will review your report about “{title}”.</Alert>
      ) : (
        <form onSubmit={onSubmit} noValidate className="relative grid gap-4 rounded-2xl border border-line bg-surface p-5">
          <h3 className="font-display text-lg font-semibold text-ink">Report a copyright concern</h3>
          <p className="text-sm text-muted">
            If you believe “{title}” is shared without permission, tell us why and how to reach you.
          </p>
          {formError && <Alert kind="error">{formError}</Alert>}
          <Field label="Your name" value={name} onChange={(e) => setName(e.target.value)} error={errors.name} maxLength={120} />
          <Field label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} error={errors.email} />
          <label className="grid gap-1.5 text-sm font-medium text-ink">
            Details
            <textarea
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              rows={4}
              maxLength={4000}
              className={`rounded-xl border bg-surface px-4 py-2.5 font-normal text-ink focus:outline-none ${
                errors.details ? 'border-red-500' : 'border-line focus:border-primary'
              }`}
            />
            {errors.details && <span className="text-sm font-normal text-red-500">{errors.details}</span>}
          </label>
          <Honeypot value={website} onChange={setWebsite} />
          <div className="flex gap-3">
            <Button type="submit" loading={busy}>
              Submit report
            </Button>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
          </div>
        </form>
      )}
    </div>
  )
}
