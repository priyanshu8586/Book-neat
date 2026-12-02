import { Check } from 'lucide-react'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '../app/auth-context'
import { Alert, Button } from '../components/ui/Form'
import { effectivePlan, getMySubscription, getPlans, startCheckout, type PlanId } from '../lib/billing'
import { errorText } from '../lib/api'
import { useAsync } from '../lib/useAsync'

const CARDS: { id: PlanId; name: string; blurb: string; features: string[] }[] = [
  { id: 'free', name: 'Free', blurb: 'Start reading today.', features: ['All free books', 'Personal library of up to 20 books', 'Basic reading features'] },
  { id: 'standard', name: 'Standard', blurb: 'For regular readers.', features: ['Eligible premium books', 'Unlimited personal library', 'Reading progress and bookmarks on every device'] },
  { id: 'premium', name: 'Premium', blurb: 'For readers who want it all.', features: ['All eligible subscription books', 'Unlimited personal library', 'Reading progress and bookmarks on every device'] },
]

export default function Plans() {
  const { user } = useAuth()
  const [params] = useSearchParams()
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const plans = useAsync(() => getPlans(), 'plans')
  const mine = useAsync(() => (user ? getMySubscription(user.id) : Promise.resolve(null)), `mysub:${user?.id ?? 'anon'}`)
  const current = effectivePlan(mine.data)

  async function choose(plan: 'standard' | 'premium') {
    setBusy(plan)
    setError(null)
    try {
      await startCheckout(plan)
    } catch (e) {
      setError(errorText(e))
      setBusy(null)
    }
  }

  return (
    <div className="mx-auto max-w-5xl px-4 pb-20 pt-12 sm:px-6">
      <h1 className="font-display text-4xl font-semibold text-ink">Choose your plan</h1>
      <p className="mt-2 max-w-2xl text-muted">Read free books at no cost, or subscribe to unlock premium titles. Cancel any time from your account.</p>
      <div className="mt-4 grid gap-3" aria-live="polite">
        {params.get('billing') === 'cancelled' && <Alert kind="error">Checkout was cancelled. You have not been charged.</Alert>}
        {error && <Alert kind="error">{error}</Alert>}
        {plans.data?.testMode && <Alert kind="success">Payments run in Stripe test mode. Use Stripe's test card 4242 4242 4242 4242 with any future date and any CVC. No real money is charged.</Alert>}
      </div>
      <ul className="mt-8 grid grid-cols-[minmax(0,1fr)] gap-5 md:grid-cols-3">
        {CARDS.map((c) => {
          const price = c.id === 'free' ? 'Free' : plans.data?.prices[c.id] ?? null
          const available = c.id === 'free' || Boolean(plans.data?.available[c.id])
          const isCurrent = current === c.id
          return (
            <li key={c.id} className={`flex flex-col rounded-3xl border bg-surface p-6 shadow-card ${isCurrent ? 'border-primary' : 'border-line'}`}>
              <h2 className="font-display text-2xl font-semibold text-ink">{c.name}</h2>
              <p className="text-sm text-muted">{c.blurb}</p>
              <p className="mt-4 font-display text-3xl font-semibold text-ink">{plans.loading ? '…' : (price ?? 'Not available yet')}</p>
              <ul className="mt-5 grid flex-1 content-start gap-2 text-sm text-ink">
                {c.features.map((f) => (
                  <li key={f} className="flex gap-2"><Check size={16} className="mt-0.5 shrink-0 text-primary" aria-hidden /> {f}</li>
                ))}
              </ul>
              <div className="mt-6">
                {isCurrent ? (
                  <p className="rounded-full bg-primary/15 px-4 py-2 text-center text-sm font-semibold text-link">Your current plan</p>
                ) : c.id === 'free' ? null : !user ? (
                  <Link to="/login" state={{ from: '/plans' }} className="block rounded-full bg-primary px-4 py-2.5 text-center text-sm font-semibold text-white hover:opacity-90">Log in to subscribe</Link>
                ) : current !== 'free' ? (
                  <Link to="/account" className="block rounded-full border border-line px-4 py-2.5 text-center text-sm font-semibold text-ink hover:bg-surface-2">Change in Manage billing</Link>
                ) : (
                  <Button type="button" className="w-full" disabled={!available} loading={busy === c.id} onClick={() => void choose(c.id as 'standard' | 'premium')}>
                    {available ? `Subscribe to ${c.name}` : 'Not available yet'}
                  </Button>
                )}
              </div>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
