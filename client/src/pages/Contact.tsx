import { useState, type FormEvent } from 'react'
import { Alert, Button, Field } from '../components/ui/Form'
import { Honeypot } from '../components/ui/Honeypot'
import { api, errorText } from '../lib/api'
import { validateEmail, validateName } from '../lib/validators'

export default function Contact() {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [message, setMessage] = useState('')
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
      message: message.trim().length < 10 ? 'Write at least 10 characters.' : undefined,
    }
    setErrors(next)
    if (Object.values(next).some(Boolean)) return

    setBusy(true)
    try {
      await api('/contact', { json: { name, email, message, website } })
      setSent(true)
    } catch (err) {
      setFormError(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto max-w-2xl px-4 pt-12 sm:px-6">
      <h1 className="font-display text-4xl font-semibold text-ink">Contact us</h1>
      <p className="mt-2 text-muted">Questions, feedback or trouble with an account? Send us a note.</p>

      <div className="relative mt-8 rounded-3xl border border-line bg-surface p-6 shadow-card sm:p-8">
        {sent ? (
          <Alert kind="success">Thanks, your message is on its way. We'll reply by email.</Alert>
        ) : (
          <form onSubmit={onSubmit} noValidate className="grid gap-4">
            {formError && <Alert kind="error">{formError}</Alert>}
            <Field label="Your name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} error={errors.name} maxLength={120} />
            <Field label="Email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} error={errors.email} />
            <label className="grid gap-1.5 text-sm font-medium text-ink">
              Message
              <textarea
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                rows={6}
                maxLength={4000}
                aria-invalid={errors.message ? true : undefined}
                className={`rounded-xl border bg-surface px-4 py-2.5 font-normal text-ink focus:outline-none ${
                  errors.message ? 'border-red-500' : 'border-line focus:border-primary'
                }`}
              />
              {errors.message && <span className="text-sm font-normal text-red-500">{errors.message}</span>}
            </label>
            <Honeypot value={website} onChange={setWebsite} />
            <div>
              <Button type="submit" loading={busy}>
                Send message
              </Button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
