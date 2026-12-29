import { useId, useState } from 'react'
import { Button } from './button'

type Option = { id: string; label: string; hidden?: boolean }
const limit = 24
function filtered(options: Option[], query: string) {
  const words = query.trim().toLocaleLowerCase().split(/\s+/)
  return options.filter((x) => !x.hidden && words.every((w) => x.label.toLocaleLowerCase().includes(w)))
}
export const documentOptions = (docs: { id: string; title: string; head?: number }[]) =>
  docs.map((d) => ({ id: d.id, label: d.title + (d.head ? ' · v' + d.head : '') }))

export function ResourceSelect({
  label,
  options,
  value,
  onChange,
  placeholder = 'Choose a document',
  name,
  required,
}: {
  label: string
  options: Option[]
  value: string
  onChange: (value: string) => void
  placeholder?: string
  name?: string
  required?: boolean
}) {
  const [query, setQuery] = useState('')
  const note = useId()
  const matches = filtered(options, query)
  const current = options.find((x) => x.id === value)
  const choices = matches.filter((x) => x.id !== value).slice(0, limit - Number(!!current))
  const overflow = matches.length > choices.length + Number(matches.some((x) => x.id === value))
  return (
    <div className="resourcePicker">
      {options.length > limit && (
        <label>
          Filter {label.toLocaleLowerCase()}
          <input
            type="search"
            value={query}
            placeholder="Find by title…"
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
      )}
      <label>
        {label}
        <select
          name={name}
          required={required}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-describedby={note}
        >
          <option value="">{placeholder}</option>
          {current && <option value={current.id}>{current.label}</option>}
          {!current && value && (
            <option value={value} disabled>
              Selected resource unavailable
            </option>
          )}
          {choices.map((x) => (
            <option value={x.id} key={x.id}>
              {x.label}
            </option>
          ))}
        </select>
      </label>
      <small id={note} role="status">
        {overflow
          ? 'Showing up to ' + limit + ' choices. Filter to narrow the list.'
          : !matches.length
            ? current
              ? 'No matches. The current selection is retained.'
              : 'No matches.'
            : ''}
      </small>
    </div>
  )
}

export function ResourceChecks({
  label,
  options,
  values,
  onChange,
  locked = [],
}: {
  label: string
  options: Option[]
  values: string[]
  onChange: (next: string[]) => void
  locked?: string[]
}) {
  const [query, setQuery] = useState('')
  const selected = new Set(values)
  const matches = filtered(options, query)
  const results = matches
  const names = new Map(options.map((x) => [x.id, x.label]))
  return (
    <fieldset className="resourcePicker">
      <legend>
        {label} · {values.length} selected
      </legend>
      {!!values.length && (
        <ul className="resourceSelection">
          {values.map((id) => (
            <li key={id}>
              <span>
                {names.get(id) ?? 'Selected resource'}
                {locked.includes(id) && ' · Required'}
              </span>
              {!locked.includes(id) && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label={'Remove ' + (names.get(id) ?? 'resource')}
                  onClick={() => onChange(values.filter((value) => value !== id))}
                >
                  Remove
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {options.length > limit && (
        <label>
          Filter {label.toLocaleLowerCase()}
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter choices…"
          />
        </label>
      )}
      <div className="resourceOptions">
        {results.slice(0, limit).map((x) => (
          <label key={x.id}>
            <input
              type="checkbox"
              checked={selected.has(x.id)}
              disabled={locked.includes(x.id)}
              onChange={(e) =>
                onChange(e.target.checked ? [...values, x.id] : values.filter((id) => id !== x.id))
              }
            />
            {x.label}
          </label>
        ))}
      </div>
      <small role="status">
        {!results.length
          ? 'No matches.'
          : results.length > limit
            ? 'Showing the first ' + limit + ' choices. Filter to see others.'
            : ''}
      </small>
    </fieldset>
  )
}
