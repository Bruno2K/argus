import { ResourceChecks } from '../components/ui/resource-picker'
import { useDialogFocus } from '../components/ui/dialog-focus'
import { createContext, useContext, type ReactNode } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { X, ChevronLeft, ChevronRight, BookOpen } from 'lucide-react'
import { Button } from '../components/ui/button'
import { url, type Route } from '../library/common'
import type { Dataset, Pin, Proposal } from '../../../api/src/planning/model'
export * from '../../../api/src/planning/model'
export { Button }
type Context = {
  d: Dataset
  r: Route
  busy: boolean
  error: string
  fail: (text: string) => void
  save: (op: string, data: object, next?: (result: any) => void) => Promise<void>
}
export const PlanningContext = createContext<Context>(null!)
export const useP = () => useContext(PlanningContext)
export function path(r: Route) {
  const q = new URLSearchParams(Object.entries(r).filter(([, v]) => v))
  return '#/projects' + (q.size ? '?' + q : '')
}
export const go = (r: Route) => {
  location.hash = path(r)
}
export function useNav() {
  const { r } = useP()
  const plain = {
    ...r,
    mode: '',
    id: '',
    source: '',
    sourceReturn: '',
    anchor: '',
    rev: '',
    planId: '',
    editKey: '',
    kind: '',
  }
  return {
    close: () => go(plain),
    open: (mode: string, id = '', extra: Route = {}) => go({ ...plain, mode, id, ...extra }),
  }
}
export const split = (value: string) =>
  value
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean)
export const key = () => crypto.randomUUID()
export const short = (id: string) => id.slice(0, 8).toUpperCase()
export const day = (s: string) =>
  s
    ? new Date(s + 'T12:00:00').toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      })
    : 'Undated'
export const stamp = (s: string) =>
  new Date(s).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
export const getData = async (endpoint = '', data?: object) => {
  const res = await fetch('/api/planning' + (endpoint ? '/' + endpoint : ''), {
    cache: 'no-store',
    ...(data
      ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }
      : {}),
  })
  if (!res.ok) {
    const message = (await res.json().catch(() => ({}))).message
    throw Error(
      [401, 403, 404].includes(res.status)
        ? 'Access denied or record unavailable.'
        : res.status >= 500
          ? 'Planning is unavailable. Try again.'
          : message || 'Could not save changes.'
    )
  }
  return res.json()
}
export function status(d: Dataset, p: Proposal) {
  const decision = d.decisions.find((x) => x.proposal === p.id)
  if (decision) return decision.result
  if (d.proposals.some((x) => x.draft === p.draft && x.edition > p.edition)) return 'Superseded'
  if (p.project && (d.roadmaps.find((x) => x.project === p.project)?.id ?? null) !== p.base)
    return 'Needs review'
  return 'Pending'
}
export function Window({
  title,
  children,
  wide = false,
  onClose,
}: {
  title: string
  children: ReactNode
  wide?: boolean
  onClose?: () => void
}) {
  const { close } = useNav(),
    { error } = useP()
  const focus = useDialogFocus()
  return (
    <Dialog.Root
      open
      onOpenChange={(v) => {
        if (!v) (onClose ?? close)()
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" />
        <Dialog.Content
          {...focus}
          aria-describedby={undefined}
          className={'plan finder pw ' + (wide ? 'wide' : '')}
        >
          <div className="bar winTitle">
            <Dialog.Title>{title}</Dialog.Title>
            <Dialog.Close asChild>
              <Button size="icon" variant="ghost" aria-label="Close">
                <X />
              </Button>
            </Dialog.Close>
          </div>
          {error && (
            <p role="alert" className="problem">
              {error}
            </p>
          )}
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
export function Field({
  label,
  value,
  set,
  long = false,
  type = 'text',
  required = false,
  hint,
  placeholder,
}: {
  label: string
  value: string
  set: (v: string) => void
  long?: boolean
  type?: string
  required?: boolean
  hint?: string
  placeholder?: string
}) {
  const props = {
    'aria-label': label,
    value,
    required,
    placeholder,
    onChange: (ev: { target: { value: string } }) => set(ev.target.value),
  }
  return (
    <label className="field">
      {label}
      {long ? <textarea rows={3} {...props} /> : <input {...props} type={type} />}
      {hint && <small>{hint}</small>}
    </label>
  )
}
export function Pick({
  label,
  value,
  set,
  options,
  placeholder,
}: {
  label: string
  value: string
  set: (v: string) => void
  options: (string | [string, string])[]
  placeholder?: string
}) {
  return (
    <label className="field">
      {label}
      <select aria-label={label} value={value} onChange={(e) => set(e.target.value)}>
        {placeholder && <option value="">{placeholder}</option>}
        {options.map((x) =>
          Array.isArray(x) ? (
            <option key={x[0]} value={x[0]}>
              {x[1]}
            </option>
          ) : (
            <option key={x}>{x}</option>
          )
        )}
      </select>
    </label>
  )
}
export function Checks({
  label,
  values,
  set,
  options,
  locked = [],
}: {
  label: string
  values: string[]
  set: (v: string[]) => void
  options: [string, string][]
  locked?: string[]
}) {
  return (
    <ResourceChecks
      label={label}
      values={values}
      onChange={set}
      locked={locked}
      options={options.map(([id, label]) => ({ id, label }))}
    />
  )
}
export function Pages({
  total,
  page,
  set,
  size = 10,
}: {
  total: number
  page: number
  set: (n: number) => void
  size?: number
}) {
  const end = Math.ceil(total / size)
  return total > size ? (
    <div className="bar pager">
      <small>
        {(page - 1) * size + 1}–{Math.min(page * size, total)} of {total}
      </small>
      <div className="actions">
        <Button size="sm" variant="outline" onClick={() => set(page - 1)} disabled={page <= 1}>
          <ChevronLeft />
          Previous
        </Button>
        <small>
          {page} / {end}
        </small>
        <Button size="sm" variant="outline" onClick={() => set(page + 1)} disabled={page >= end}>
          Next
          <ChevronRight />
        </Button>
      </div>
    </div>
  ) : null
}
export function Pins({ pins }: { pins: Pin[] }) {
  return (
    <>
      {pins.map((p) => (
        <a
          key={p.document + p.version + p.anchor}
          className="cite"
          href={url({ doc: p.document, rev: String(p.version), anchor: p.anchor })}
        >
          <BookOpen />
          <span>
            <b>
              {p.title} · v{p.version}
            </b>
            <small>{p.excerpt || 'Open passage'}</small>
          </span>
        </a>
      ))}
    </>
  )
}
