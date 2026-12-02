import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '../app/auth-context'
import { Alert, Button } from '../components/ui/Form'
import { errorText } from '../lib/api'
import { effectivePlan, getMySubscription, openBillingPortal } from '../lib/billing'
import { useAsync } from '../lib/useAsync'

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

export default function Subscription() {
  return (
    <div className="mx-auto max-w-2xl px-4 pt-12 sm:px-6">
      <h1 className="font-display text-4xl font-semibold text-ink">Subscription</h1>
      <p className="mt-2 text-muted">Your plan and billing.</p>
      <div className="mt-8 grid gap-6">
        <BillingCard />
      </div>
    </div>
  )
}
