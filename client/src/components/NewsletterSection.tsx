import { useState, type FormEvent } from 'react'
import { api, errorText } from '../lib/api'
import { validateEmail } from '../lib/validators'
import { Button } from './ui/Form'
import { Honeypot } from './ui/Honeypot'

export function NewsletterSection() {
  const [email, setEmail] = useState('')
  const [website, setWebsite] = useState('')
  const [message, setMessage] = useState<{ kind: 'error' | 'success'; text: string } | null>(null)
  const [busy, setBusy] = useState(false)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    const invalid = validateEmail(email)
    if (invalid) {
      setMessage({ kind: 'error', text: invalid })
      return
    }
    setBusy(true)
    setMessage(null)
    try {
      await api('/newsletter', { json: { email, website } })
      setMessage({ kind: 'success', text: "You're on the list. Watch your inbox for new arrivals." })
      setEmail('')
    } catch (err) {
      setMessage({ kind: 'error', text: errorText(err) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="mx-auto mt-20 max-w-6xl px-4 sm:px-6" aria-labelledby="newsletter-heading">
      <div
        className="relative grid gap-6 overflow-hidden rounded-3xl p-8 text-white sm:p-12 md:grid-cols-[1.1fr_1fr] md:items-center"
        style={{ background: 'linear-gradient(135deg, var(--primary), var(--secondary))' }}
      >
        <div>
          <h2 id="newsletter-heading" className="font-display text-3xl font-semibold leading-tight">
            New books, straight to your inbox.
          </h2>
          <p className="mt-2 text-white/80">A short note when fresh titles arrive. No spam, unsubscribe any time.</p>
        </div>
        <form onSubmit={onSubmit} noValidate className="relative grid gap-3">
          <label htmlFor="newsletter-email" className="sr-only">
            Email address
          </label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              id="newsletter-email"
              type="email"
              autoComplete="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="min-w-0 flex-1 rounded-full border-0 bg-white px-5 py-3 text-slate-900 placeholder:text-slate-500 focus:outline-none"
            />
            <Button type="submit" loading={busy} className="!bg-slate-900 !text-white">
              Subscribe
            </Button>
          </div>
          <Honeypot value={website} onChange={setWebsite} />
          {message && (
            <p role={message.kind === 'error' ? 'alert' : 'status'} className="text-sm font-medium text-white">
              {message.text}
            </p>
          )}
        </form>
      </div>
    </section>
  )
}
