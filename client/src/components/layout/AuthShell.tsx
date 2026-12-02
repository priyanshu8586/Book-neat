import { BookOpen } from 'lucide-react'
import type { ReactNode } from 'react'

interface Props {
  title: string
  subtitle?: string
  children: ReactNode
  footer?: ReactNode
}

/** Two-panel layout used by every auth page: a brand panel and the form. */
export function AuthShell({ title, subtitle, children, footer }: Props) {
  return (
    <div className="mx-auto grid max-w-5xl gap-0 px-4 pt-10 sm:px-6 md:grid-cols-[1fr_1.1fr]">
      <aside
        className="hidden flex-col justify-between rounded-l-3xl p-10 text-white md:flex"
        style={{ background: 'linear-gradient(155deg, var(--primary), var(--secondary))' }}
      >
        <span className="grid h-11 w-11 place-items-center rounded-full bg-white/20">
          <BookOpen size={22} aria-hidden />
        </span>
        <div>
          <p className="font-display text-3xl font-semibold leading-snug">
            Your shelf, wherever you read.
          </p>
          <p className="mt-3 text-sm leading-relaxed text-white/80">
            Save your place, bookmark the pages you love and pick up exactly where you left off.
          </p>
        </div>
      </aside>

      <section className="rounded-3xl border border-line bg-surface p-7 shadow-card sm:p-10 md:rounded-l-none">
        <h1 className="font-display text-3xl font-semibold text-ink">{title}</h1>
        {subtitle && <p className="mt-2 text-sm text-muted">{subtitle}</p>}
        <div className="mt-7">{children}</div>
        {footer && <div className="mt-6 text-center text-sm text-muted">{footer}</div>}
      </section>
    </div>
  )
}
