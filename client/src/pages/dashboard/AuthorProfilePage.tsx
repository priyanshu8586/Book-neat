import { BadgeCheck } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../../app/auth-context'
import { Alert, Button, Field } from '../../components/ui/Form'
import { ErrorState, PageFallback } from '../../components/ui/States'
import { getMyAuthor, saveAuthor, type AuthorProfile } from '../../lib/authoring'
import { useAsync } from '../../lib/useAsync'
import { validateName } from '../../lib/validators'

export default function AuthorProfilePage() {
  const { user } = useAuth()
  const userId = user?.id ?? ''
  const [version, setVersion] = useState(0)
  const { data, loading, error } = useAsync(() => getMyAuthor(userId), `author:${userId}:${version}`)

  if (loading && data === null) return <PageFallback />
  if (error) return <ErrorState message={error} />
  // key resets the form when the saved profile changes
  return <AuthorForm key={data?.id ?? 'new'} author={data} userId={userId} onSaved={() => setVersion((v) => v + 1)} />
}

function AuthorForm({ author, userId, onSaved }: { author: AuthorProfile | null; userId: string; onSaved: () => void }) {
  const navigate = useNavigate()
  const [name, setName] = useState(author?.display_name ?? '')
  const [bio, setBio] = useState(author?.bio ?? '')
  const [nameError, setNameError] = useState<string | null>(null)
  const [msg, setMsg] = useState<{ kind: 'error' | 'success'; text: string } | null>(null)
  const [busy, setBusy] = useState(false)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    const invalid = validateName(name)
    setNameError(invalid)
    if (invalid) return
    setBusy(true)
    setMsg(null)
    try {
      await saveAuthor(userId, author?.id ?? null, { display_name: name, bio })
      setMsg({ kind: 'success', text: author ? 'Author profile updated.' : 'Author profile created.' })
      onSaved()
      if (!author) navigate('/dashboard/books/new')
    } catch (err) {
      setMsg({ kind: 'error', text: err instanceof Error ? err.message : 'Something went wrong.' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <h1 className="font-display text-3xl font-semibold text-ink sm:text-4xl">Author profile</h1>
      <p className="mt-1 max-w-xl text-muted">
        {author ? 'This is how you appear on your books.' : 'Create an author profile to upload and publish your books on BookNest.'}
      </p>

      {author && (
        <p className="mt-4 flex items-center gap-2 text-sm">
          {author.verified ? (
            <>
              <BadgeCheck size={17} className="text-primary" aria-hidden /> <span className="font-medium text-ink">Verified author</span>
            </>
          ) : (
            <span className="text-muted">Not verified yet. An administrator reviews author profiles.</span>
          )}
        </p>
      )}

      <form onSubmit={onSubmit} noValidate className="mt-6 grid max-w-xl gap-4 rounded-3xl border border-line bg-surface p-6 shadow-card">
        {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}
        <Field label="Author or publisher name" value={name} onChange={(e) => setName(e.target.value)} error={nameError} maxLength={120} hint="Shown publicly next to your books." />
        <label className="grid gap-1.5 text-sm font-medium text-ink">
          About you (optional)
          <textarea
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            rows={4}
            maxLength={2000}
            className="rounded-xl border border-line bg-surface px-4 py-2.5 font-normal text-ink focus:border-primary focus:outline-none"
          />
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" loading={busy}>
            {author ? 'Save profile' : 'Create author profile'}
          </Button>
          {author && (
            <Link to="/dashboard/books" className="text-sm font-medium text-link hover:underline">
              Go to my books
            </Link>
          )}
        </div>
      </form>
    </div>
  )
}
