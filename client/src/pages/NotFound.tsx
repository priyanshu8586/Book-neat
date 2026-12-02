import { Link } from 'react-router-dom'

export default function NotFound() {
  return (
    <div className="mx-auto max-w-md px-4 py-24 text-center">
      <p className="font-display text-7xl font-semibold text-primary">404</p>
      <h1 className="mt-4 font-display text-2xl font-semibold text-ink">This page isn't on our shelves</h1>
      <p className="mt-2 text-muted">The link may be broken, or the page may have moved.</p>
      <Link to="/" className="mt-8 inline-block rounded-full bg-primary px-6 py-2.5 font-medium text-white hover:opacity-90">
        Back to home
      </Link>
    </div>
  )
}
