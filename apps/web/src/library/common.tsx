import { useDialogFocus } from '../components/ui/dialog-focus'
import { useSyncExternalStore, type ReactNode } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import { Button } from '../components/ui/button'
export type NodeRow = {
  id: string
  name: string
  day: string
  kind: 'area' | 'topic' | 'thread'
  parent: string | null
  archived: boolean
  system_key?: string
  project?: string
}
export type Doc = {
  id: string
  kind: string
  title: string
  captured: string
  tags: string[]
  head: number
}
export type Catalog = {
  archived: { id: string; title: string }[]
  nodes: NodeRow[]
  docs: Doc[]
  memberships: { document: string; thread: string; featured: boolean }[]
}
export type Route = Record<string, string>
const subscribe = (callback: () => void) => {
  window.addEventListener('hashchange', callback)
  return () => window.removeEventListener('hashchange', callback)
}
export function useRoute() {
  return Object.fromEntries(
    new URLSearchParams(useSyncExternalStore(subscribe, () => location.hash).split('?')[1])
  ) as Route
}
export function url(r: Route = {}) {
  const q = new URLSearchParams(Object.entries(r).filter(([, v]) => v))
  return '#/documents' + (q.size ? '?' + q : '')
}
export function route(r: Route = {}) {
  location.hash = url(r)
}
export function path(c: Catalog, id?: string): NodeRow[] {
  const a: NodeRow[] = []
  while (id && a.length < 3) {
    const n = c.nodes.find((v) => v.id === id)
    if (!n) break
    a.unshift(n)
    id = n.parent ?? undefined
  }
  return a
}
export const trail = (c: Catalog, id: string) =>
  path(c, id)
    .map((n) => n.name)
    .join(' / ')
export const tagList = (v: string) =>
  v
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean)
export const date = (s: string) =>
  new Date(s).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })
export class Failure extends Error {
  constructor(
    public status: number,
    m: string
  ) {
    super(m)
  }
}
export async function api<T = any>(endpoint = '', data?: object, keepalive = false): Promise<T> {
  return workspaceRequest<T>('library' + (endpoint ? '/' + endpoint : ''), data, keepalive)
}
export async function workspaceRequest<T>(
  endpoint: string,
  data?: object,
  keepalive = false
): Promise<T> {
  const res = await fetch('/api/' + endpoint, {
    cache: 'no-store',
    keepalive,
    ...(data
      ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }
      : {}),
  })
  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    throw new Failure(
      res.status,
      res.status === 401
        ? 'Your session ended. Sign in again.'
        : res.status === 413
          ? 'The content is too large.'
          : res.status >= 500
            ? 'Service unavailable. Please retry.'
            : (err.message ?? 'Action unavailable')
    )
  }
  return res.json()
}
export function Modal({
  close,
  title,
  children,
}: {
  title: string
  close: () => void
  children: ReactNode
}) {
  const focus = useDialogFocus()
  return (
    <Dialog.Root
      open
      onOpenChange={(v) => {
        if (!v) close()
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" />
        <Dialog.Content {...focus} aria-describedby={undefined} className="finder lib modal">
          <Dialog.Title>{title}</Dialog.Title>
          <Dialog.Close asChild>
            <Button className="close" size="icon" variant="ghost" aria-label="Close">
              <X />
            </Button>
          </Dialog.Close>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
export function Threads({
  catalog,
  skip = [],
  name = 'thread',
}: {
  catalog: Catalog
  skip?: string[]
  name?: string
}) {
  return (
    <select name={name} aria-label="Destination thread" required defaultValue="">
      <option disabled value="">
        Choose a thread
      </option>
      {catalog.nodes
        .filter((n) => n.kind === 'thread' && !skip.includes(n.id) && !path(catalog, n.id)[0]?.archived)
        .map((n) => (
          <option key={n.id} value={n.id}>
            {trail(catalog, n.id)}
          </option>
        ))}
    </select>
  )
}
