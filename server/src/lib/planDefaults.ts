/** Plan cards used when the `plan_settings` table is missing or empty, and the base for the admin editor. */
export type PlanId = 'free' | 'standard' | 'premium'

export interface PlanCard {
  id: PlanId
  name: string
  blurb: string
  features: string[]
  visible: boolean
}

export const PLAN_IDS: PlanId[] = ['free', 'standard', 'premium']

export const DEFAULT_CARDS: PlanCard[] = [
  { id: 'free', name: 'Free', blurb: 'Start reading today.', features: ['All free books', 'Personal library of up to 20 books', 'Basic reading features'], visible: true },
  { id: 'standard', name: 'Standard', blurb: 'For regular readers.', features: ['Eligible premium books', 'Unlimited personal library', 'Reading progress and bookmarks on every device'], visible: true },
  { id: 'premium', name: 'Premium', blurb: 'For readers who want it all.', features: ['All eligible subscription books', 'Unlimited personal library', 'Reading progress and bookmarks on every device'], visible: true },
]

interface Row {
  plan: string
  name: string
  blurb: string
  features: string[]
  is_visible: boolean
}

/** Stored rows win; anything missing falls back to the default card, so the Plans page never breaks. */
export function mergeCards(rows: Row[] | null | undefined): PlanCard[] {
  return DEFAULT_CARDS.map((d) => {
    const r = rows?.find((x) => x.plan === d.id)
    if (!r) return d
    return { id: d.id, name: r.name, blurb: r.blurb, features: r.features ?? [], visible: d.id === 'free' ? true : r.is_visible }
  })
}
