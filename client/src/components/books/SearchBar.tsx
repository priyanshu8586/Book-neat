import { Search } from 'lucide-react'
import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { suggestBooks } from '../../lib/books'

interface Props {
  value: string
  onChange: (value: string) => void
  /** Called on Enter / button press. Defaults to opening the Explore page. */
  onSubmit?: (value: string) => void
  placeholder?: string
  large?: boolean
}

type Suggestion = Awaited<ReturnType<typeof suggestBooks>>[number]

export function SearchBar({ value, onChange, onSubmit, placeholder = 'Search by title or author', large }: Props) {
  const navigate = useNavigate()
  const listId = useId()
  const [suggestions, setSuggestions] = useState<Suggestion[]>([])
  const [open, setOpen] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)

  // Debounced suggestions. Failures just hide the dropdown; search itself still works.
  useEffect(() => {
    if (value.trim().length < 2) {
      setSuggestions([])
      return
    }
    let active = true
    const timer = setTimeout(() => {
      suggestBooks(value)
        .then((s) => active && setSuggestions(s))
        .catch(() => active && setSuggestions([]))
    }, 250)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [value])

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [])

  const submit = (e: FormEvent) => {
    e.preventDefault()
    setOpen(false)
    if (onSubmit) onSubmit(value)
    else navigate(`/explore${value.trim() ? `?q=${encodeURIComponent(value.trim())}` : ''}`)
  }

  const showList = open && suggestions.length > 0

  return (
    <div ref={wrapRef} className="relative w-full">
      <form onSubmit={submit} role="search" className="relative">
        <label htmlFor={`${listId}-input`} className="sr-only">
          Search books
        </label>
        <Search
          aria-hidden
          size={large ? 20 : 18}
          className={`pointer-events-none absolute top-1/2 -translate-y-1/2 text-muted ${large ? 'left-5' : 'left-4'}`}
        />
        <input
          id={`${listId}-input`}
          type="search"
          value={value}
          maxLength={80}
          autoComplete="off"
          placeholder={placeholder}
          aria-expanded={showList}
          aria-controls={listId}
          onChange={(e) => {
            onChange(e.target.value)
            setOpen(true)
          }}
          onFocus={() => setOpen(true)}
          className={`w-full rounded-full border border-line bg-surface text-ink shadow-card placeholder:text-muted focus:border-primary focus:outline-none ${
            large ? 'py-4 pl-13 pr-32 text-base' : 'py-2.5 pl-11 pr-24 text-sm'
          }`}
        />
        <button
          type="submit"
          className={`absolute top-1/2 -translate-y-1/2 rounded-full bg-primary font-medium text-white transition-opacity hover:opacity-90 ${
            large ? 'right-2 px-5 py-2.5 text-sm' : 'right-1.5 px-4 py-1.5 text-sm'
          }`}
        >
          Search
        </button>
      </form>

      {showList && (
        <ul
          id={listId}
          className="absolute z-30 mt-2 w-full overflow-hidden rounded-2xl border border-line bg-surface p-1 shadow-card"
        >
          {suggestions.map((s) => (
            <li key={s.id}>
              <button
                type="button"
                onClick={() => {
                  setOpen(false)
                  navigate(`/books/${s.slug}`)
                }}
                className="flex w-full items-baseline justify-between gap-3 rounded-xl px-4 py-2.5 text-left hover:bg-surface-2"
              >
                <span className="truncate font-medium text-ink">{s.title}</span>
                <span className="shrink-0 text-xs text-muted">{s.author_name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
