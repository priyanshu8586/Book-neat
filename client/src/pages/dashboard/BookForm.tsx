import { CheckCircle2, Circle, ImagePlus, Upload } from 'lucide-react'
import { useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../../app/auth-context'
import { StatusBadge } from '../../components/books/StatusBadge'
import { Alert, Button, Field } from '../../components/ui/Form'
import { ErrorState, PageFallback } from '../../components/ui/States'
import { ApiError, errorText } from '../../lib/api'
import {
  BOOK_MAX_BYTES,
  COVER_MAX_BYTES,
  LICENSES,
  createBook,
  fetchAllCategories,
  getMyAuthor,
  getMyBook,
  submitBook,
  updateBook,
  uploadBookFile,
  uploadCover,
  type BookInput,
  type BookRecord,
} from '../../lib/authoring'
import { coverUrl, languageName } from '../../lib/books'
import { useAsync } from '../../lib/useAsync'

const LANGUAGES = ['en', 'hi', 'bn', 'ta', 'te', 'mr', 'gu', 'ur', 'es', 'fr', 'de', 'pt', 'it', 'ru', 'ar', 'ja', 'ko', 'zh']
const fieldCls = 'w-full min-w-0 rounded-xl border border-line bg-surface px-4 py-2.5 font-normal text-ink focus:border-primary focus:outline-none'

function Card({ title, children, hint }: { title: string; children: ReactNode; hint?: string }) {
  return (
    <section className="rounded-3xl border border-line bg-surface p-6 shadow-card">
      <h2 className="font-display text-xl font-semibold text-ink">{title}</h2>
      {hint && <p className="mt-1 text-sm text-muted">{hint}</p>}
      <div className="mt-4 min-w-0">{children}</div>
    </section>
  )
}

export default function BookForm() {
  const { id } = useParams()
  const { user } = useAuth()
  const userId = user?.id ?? ''
  const author = useAsync(() => getMyAuthor(userId), `author:${userId}`)
  const categories = useAsync(fetchAllCategories, 'all-categories')
  const book = useAsync(() => (id ? getMyBook(id) : Promise.resolve(null)), `book:${id ?? 'new'}`)

  if (author.loading || categories.loading || book.loading) return <PageFallback />
  const err = author.error ?? categories.error ?? book.error
  if (err) return <ErrorState message={err} />

  if (!author.data) {
    return (
      <div className="max-w-xl">
        <Alert kind="error">You need an author profile before you can add books.</Alert>
        <Link to="/dashboard/author" className="mt-4 inline-block font-medium text-link hover:underline">
          Create your author profile
        </Link>
      </div>
    )
  }
  if (id && (!book.data || book.data.author_id !== author.data.id)) {
    return (
      <div className="max-w-xl">
        <Alert kind="error">That book could not be found.</Alert>
        <Link to="/dashboard/books" className="mt-4 inline-block font-medium text-link hover:underline">
          Back to my books
        </Link>
      </div>
    )
  }
  return <FormBody key={id ?? 'new'} authorId={author.data.id} initial={book.data} categories={categories.data ?? []} />
}

interface Errors {
  title?: string
  description?: string
  language?: string
  pages?: string
  price?: string
  copyright?: string
}

function FormBody({ authorId, initial, categories }: { authorId: string; initial: BookRecord | null; categories: { id: string; name: string }[] }) {
  const navigate = useNavigate()
  const location = useLocation()
  const justCreated = Boolean((location.state as { created?: boolean } | null)?.created)

  const [saved, setSaved] = useState<BookRecord | null>(initial)
  const [title, setTitle] = useState(initial?.title ?? '')
  const [description, setDescription] = useState(initial?.description ?? '')
  const [categoryId, setCategoryId] = useState(initial?.category_id ?? '')
  const [language, setLanguage] = useState(initial?.language ?? 'en')
  const [publishedOn, setPublishedOn] = useState(initial?.published_on ?? '')
  const [pages, setPages] = useState(initial?.pages ? String(initial.pages) : '')
  const [premium, setPremium] = useState(initial?.is_premium ?? false)
  const [price, setPrice] = useState(initial && initial.price_cents > 0 ? (initial.price_cents / 100).toFixed(2) : '')
  const [license, setLicense] = useState(initial?.license_type ?? 'all-rights-reserved')
  const [notice, setNotice] = useState(initial?.copyright_notice ?? '')
  const [errors, setErrors] = useState<Errors>({})
  const [msg, setMsg] = useState<{ kind: 'error' | 'success'; text: string } | null>(
    justCreated ? { kind: 'success', text: 'Draft saved. Now add a cover and your book file below.' } : null,
  )
  const [busy, setBusy] = useState<null | 'save' | 'cover' | 'file' | 'submit'>(null)
  const [rights, setRights] = useState(false)
  const coverRef = useRef<HTMLInputElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const editable = !saved || saved.status === 'draft' || saved.status === 'rejected'

  function collect(): { input: BookInput | null; errors: Errors } {
    const e: Errors = {}
    if (!title.trim()) e.title = 'Enter a title.'
    else if (title.trim().length > 200) e.title = 'Keep the title under 200 characters.'
    if (description.trim().length < 20) e.description = 'Write at least 20 characters so readers know what the book is about.'
    else if (description.length > 5000) e.description = 'Keep the description under 5000 characters.'
    if (!language) e.language = 'Choose a language.'
    const pageCount = pages.trim() ? Number(pages) : null
    if (pageCount !== null && (!Number.isInteger(pageCount) || pageCount < 1 || pageCount > 20000)) e.pages = 'Enter a whole number of pages.'
    const dollars = price.trim() ? Number(price) : 0
    if (premium && (Number.isNaN(dollars) || dollars < 0 || dollars > 10000)) e.price = 'Enter a price like 4.99, or leave it empty.'
    if (notice.length > 1000) e.copyright = 'Keep the notice under 1000 characters.'
    if (Object.keys(e).length > 0) return { input: null, errors: e }
    return {
      errors: e,
      input: {
        title: title.trim(),
        description: description.trim(),
        category_id: categoryId || null,
        language,
        published_on: publishedOn || null,
        pages: pageCount,
        is_premium: premium,
        price_cents: premium ? Math.round(dollars * 100) : 0,
        license_type: license,
        copyright_notice: notice.trim(),
      },
    }
  }

  /** Validates and saves. Returns the book id, or null if something failed (the message is already shown). */
  async function save(): Promise<string | null> {
    const { input, errors: e } = collect()
    setErrors(e)
    if (!input) {
      setMsg({ kind: 'error', text: 'Please fix the highlighted fields.' })
      return null
    }
    try {
      if (saved) {
        await updateBook(saved.id, input)
        setSaved({ ...saved, ...input })
        return saved.id
      }
      const newId = await createBook(authorId, input)
      navigate(`/dashboard/books/${newId}/edit`, { replace: true, state: { created: true } })
      return newId
    } catch (err) {
      setMsg({ kind: 'error', text: err instanceof Error ? err.message : 'Something went wrong.' })
      return null
    }
  }

  async function onSave(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setBusy('save')
    setMsg(null)
    const savedId = await save()
    if (savedId && saved) setMsg({ kind: 'success', text: 'Changes saved.' })
    setBusy(null)
  }

  async function onPick(kind: 'cover' | 'file', file: File | undefined) {
    if (!file || !saved || busy) return
    setMsg(null)
    if (kind === 'cover') {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) return setMsg({ kind: 'error', text: 'Covers must be a JPG, PNG or WebP image.' })
      if (file.size > COVER_MAX_BYTES) return setMsg({ kind: 'error', text: 'The cover must be 2 MB or smaller.' })
    } else {
      if (!/\.(pdf|epub)$/i.test(file.name)) return setMsg({ kind: 'error', text: 'Choose a PDF or EPUB file.' })
      if (file.size > BOOK_MAX_BYTES) return setMsg({ kind: 'error', text: 'The book file must be 50 MB or smaller.' })
    }
    setBusy(kind)
    try {
      if (kind === 'cover') {
        const path = await uploadCover(saved.id, file)
        setSaved({ ...saved, cover_path: path })
        setMsg({ kind: 'success', text: 'Cover uploaded.' })
      } else {
        const format = await uploadBookFile(saved.id, file)
        setSaved({ ...saved, file_format: format, file_path: 'uploaded' })
        setMsg({ kind: 'success', text: `${format.toUpperCase()} file uploaded.` })
      }
    } catch (err) {
      setMsg({ kind: 'error', text: errorText(err) })
    } finally {
      setBusy(null)
    }
  }

  async function onSubmitForReview() {
    if (!saved || busy) return
    setBusy('submit')
    setMsg(null)
    // Save the latest edits first so the reviewer sees exactly what is on screen.
    const savedId = await save()
    if (!savedId) return setBusy(null)
    try {
      await submitBook(saved.id)
      navigate('/dashboard/books', { state: { notice: `“${title.trim()}” was submitted. You'll see its status here once an administrator reviews it.` } })
    } catch (err) {
      setMsg({ kind: 'error', text: err instanceof ApiError ? err.message : errorText(err) })
      setBusy(null)
    }
  }

  // -------- read-only view for books that are in review or live
  if (saved && !editable) {
    return (
      <div className="max-w-xl">
        <h1 className="font-display text-3xl font-semibold text-ink">{saved.title}</h1>
        <p className="mt-2"><StatusBadge status={saved.status} /></p>
        <p className="mt-4 text-muted">
          {saved.status === 'pending'
            ? 'This book is waiting for an administrator to review it, so it cannot be edited right now.'
            : saved.status === 'published'
              ? 'This book is live. Published books cannot be edited here yet.'
              : 'This book is archived.'}
        </p>
        <Link to="/dashboard/books" className="mt-6 inline-block font-medium text-link hover:underline">Back to my books</Link>
      </div>
    )
  }

  const coverSrc = coverUrl(saved?.cover_path ?? null)
  const hasFile = Boolean(saved?.file_format)
  const detailsOk = description.trim().length >= 20 && title.trim().length > 0
  const canSubmit = Boolean(saved) && hasFile && detailsOk && rights && !busy

  return (
    <div className="max-w-2xl">
      <h1 className="font-display text-3xl font-semibold text-ink sm:text-4xl">{saved ? 'Edit book' : 'New book'}</h1>
      {saved && <p className="mt-2"><StatusBadge status={saved.status} /></p>}

      <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-6" aria-live="polite">
        {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}

        <form onSubmit={onSave} noValidate className="grid grid-cols-[minmax(0,1fr)] gap-6">
          <Card title="Book details">
            <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
              <Field label="Title" value={title} onChange={(e) => setTitle(e.target.value)} error={errors.title} maxLength={200} />
              <label className="grid gap-1.5 text-sm font-medium text-ink">
                Description
                <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={6} maxLength={5000} className={`${fieldCls} ${errors.description ? '!border-red-500' : ''}`} />
                {errors.description && <span className="text-sm font-normal text-red-500">{errors.description}</span>}
              </label>
              <div className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-2">
                <label className="grid gap-1.5 text-sm font-medium text-ink">
                  Category
                  <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className={fieldCls}>
                    <option value="">No category</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </label>
                <label className="grid gap-1.5 text-sm font-medium text-ink">
                  Language
                  <select value={language} onChange={(e) => setLanguage(e.target.value)} className={fieldCls}>
                    {LANGUAGES.map((l) => (
                      <option key={l} value={l}>{languageName(l)}</option>
                    ))}
                  </select>
                </label>
                <Field label="Publication date (optional)" type="date" value={publishedOn} onChange={(e) => setPublishedOn(e.target.value)} />
                <Field label="Number of pages (optional)" inputMode="numeric" value={pages} onChange={(e) => setPages(e.target.value.replace(/\D/g, '').slice(0, 5))} error={errors.pages} />
              </div>
            </div>
          </Card>

          <Card title="Access and price" hint="Free books are open to every reader. Premium books need a Standard or Premium plan.">
            <fieldset className="grid grid-cols-[minmax(0,1fr)] gap-3">
              <legend className="sr-only">Access</legend>
              <label className="flex items-center gap-3 text-sm text-ink">
                <input type="radio" name="access" checked={!premium} onChange={() => setPremium(false)} className="accent-[#6c63ff]" /> Free
              </label>
              <label className="flex items-center gap-3 text-sm text-ink">
                <input type="radio" name="access" checked={premium} onChange={() => setPremium(true)} className="accent-[#6c63ff]" /> Premium
              </label>
              {premium && (
                <Field label="List price in USD (optional)" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value.replace(/[^\d.]/g, '').slice(0, 8))} error={errors.price} hint="Leave empty for subscription-only access." />
              )}
            </fieldset>
          </Card>

          <Card title="Copyright and license" hint="Shown on your book page.">
            <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
              <label className="grid gap-1.5 text-sm font-medium text-ink">
                License
                <select value={license} onChange={(e) => setLicense(e.target.value)} className={fieldCls}>
                  {LICENSES.map((l) => (
                    <option key={l.value} value={l.value}>{l.label}</option>
                  ))}
                </select>
              </label>
              <label className="grid gap-1.5 text-sm font-medium text-ink">
                Copyright notice (optional)
                <textarea value={notice} onChange={(e) => setNotice(e.target.value)} rows={2} maxLength={1000} placeholder="© 2026 Your Name. All rights reserved." className={fieldCls} />
                {errors.copyright && <span className="text-sm font-normal text-red-500">{errors.copyright}</span>}
              </label>
            </div>
          </Card>

          <div>
            <Button type="submit" loading={busy === 'save'} disabled={Boolean(busy) && busy !== 'save'}>
              {saved ? 'Save changes' : 'Save draft'}
            </Button>
          </div>
        </form>

        {saved ? (
          <>
            <Card title="Cover image" hint="JPG, PNG or WebP, up to 2 MB.">
              <div className="flex items-center gap-4">
                <div className="h-32 w-24 shrink-0 overflow-hidden rounded-lg bg-surface-2">
                  {coverSrc ? <img src={coverSrc} alt="Current cover" className="h-full w-full object-cover" /> : <div className="grid h-full place-items-center text-muted"><ImagePlus size={26} aria-hidden /></div>}
                </div>
                <div>
                  <input ref={coverRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => { void onPick('cover', e.target.files?.[0]); e.target.value = '' }} />
                  <Button type="button" variant="ghost" loading={busy === 'cover'} disabled={Boolean(busy) && busy !== 'cover'} onClick={() => coverRef.current?.click()}>
                    {coverSrc ? 'Replace cover' : 'Upload cover'}
                  </Button>
                </div>
              </div>
            </Card>

            <Card title="Book file" hint="PDF or EPUB, up to 50 MB. Only you and administrators can see the file until the book is approved.">
              <div className="flex flex-wrap items-center gap-4">
                <p className="flex items-center gap-2 text-sm text-ink">
                  {hasFile ? <><CheckCircle2 size={18} className="text-emerald-500" aria-hidden /> {saved.file_format?.toUpperCase()} file uploaded</> : <><Circle size={18} className="text-muted" aria-hidden /> No file yet</>}
                </p>
                <input ref={fileRef} type="file" accept=".pdf,.epub,application/pdf,application/epub+zip" className="hidden" onChange={(e) => { void onPick('file', e.target.files?.[0]); e.target.value = '' }} />
                <Button type="button" variant="ghost" loading={busy === 'file'} disabled={Boolean(busy) && busy !== 'file'} onClick={() => fileRef.current?.click()}>
                  <Upload size={16} aria-hidden /> {hasFile ? 'Replace file' : 'Upload file'}
                </Button>
              </div>
              {busy === 'file' && <p className="mt-3 text-sm text-muted" role="status">Uploading. Large files can take a minute…</p>}
            </Card>

            <Card title="Submit for approval" hint="An administrator reviews every book before it goes live.">
              <ul className="grid gap-2 text-sm">
                {[
                  { ok: detailsOk, label: 'Title and a description of at least 20 characters' },
                  { ok: hasFile, label: 'Book file uploaded' },
                  { ok: Boolean(coverSrc), label: 'Cover image (recommended)' },
                ].map((c) => (
                  <li key={c.label} className="flex items-center gap-2 text-ink">
                    {c.ok ? <CheckCircle2 size={17} className="text-emerald-500" aria-hidden /> : <Circle size={17} className="text-muted" aria-hidden />}
                    {c.label}
                  </li>
                ))}
              </ul>
              <label className="mt-5 flex items-start gap-3 rounded-xl bg-surface-2 p-4 text-sm text-ink">
                <input type="checkbox" checked={rights} onChange={(e) => setRights(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[#6c63ff]" />
                <span>I confirm that I own the rights to distribute this book, or have permission from the rights holder to publish it on BookNest.</span>
              </label>
              <div className="mt-4">
                <Button type="button" onClick={onSubmitForReview} loading={busy === 'submit'} disabled={!canSubmit}>
                  Submit for approval
                </Button>
              </div>
            </Card>
          </>
        ) : (
          <p className="text-sm text-muted">Save the draft first, then you can upload a cover and your book file.</p>
        )}
      </div>
    </div>
  )
}
