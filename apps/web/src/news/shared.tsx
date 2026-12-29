import { createContext, useContext, type ReactNode } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import { Button } from '../components/ui/button'
import { workspaceRequest } from '../library/common'
import type { Policy, Release } from '../../../api/src/news/model'
export { auto, defaults, fold } from '../../../api/src/news/model'
export type { Policy, Release }
export { Button }
export { Pick, Field, Pages, stamp } from '../projects/shared'
export const post = <T,>(op: string, b: object) => workspaceRequest<T>('news/' + op, b)
export type Stats = {
  status: string
  fetched: number
  normalized: number
  deduped: number
  matched: number
  excluded: number
  undated: number
  invalid: number
  oldest: string
  newest: string
  detail: string
  checked: string
  added: number
  changed: number
  requests: number
}
export type Source = {
  starter?: string
  id: string
  version: number
  config: Policy
  status: string
  due: string
  last_result?: Stats
  busy: boolean
  more: boolean
  stale: boolean
}
export type Edition = {
  id: string
  day: string
  issue: string
  version: number
  zone: string
  total: number
  position?: string
}
export type Run = {
  id: string
  source: string
  name: string
  version: number
  mode: string
  started: string
  finished: string
  result: Stats
}
export type Desk = {
  clock: { asOf: string; arrival: string | null }
  tags: string[]
  settings: { zone: string; today: string; yesterday: string }
  sources: Source[]
  editions: Edition[]
  runs: Run[]
  network: { feed: number; playlist: number }
}
export type Entry = {
  editorial?: { size: 'High' | 'Normal' | 'Brief'; reasons: string[] }
  platform: string
  section: string
  id: string
  source: string
  name: string
  topic: string
  item: string
  observed: string
  mode: string
  reason: string
  matched: boolean
  version: number
  data: Release
  state: string
  saved: boolean
  credit?: string
  publisherPreview?: boolean
  important: boolean
  watchVersion: number
  watchDate?: string
  watchReason?: string
  watchObservation?: string
  linkedIdeas?: string[]
  document: string
  idea: string
  research: string
}
export type StoryInfo = {
  shareable: boolean
  ideas: { id: string; title: string; plans: { id: string; title: string; version: number }[] }[]
  revisions: {
    version: number
    actor: string
    created: string
    body: string
    observation: string
    publisher: string
    url: string
    policy: number
  }[]
  next: number | null
}
export type Results = {
  detail?: StoryInfo
  freshness?: { last?: string; next?: string; partial: boolean }
  items: Entry[][]
  pending?: boolean
  positionPage?: number
  total: number
  coverage?: (Stats & { name: string; version: number; received: number; source: string })[]
  summary?: Stats
}
export type StoryForm = { type: 'story'; rows: Entry[]; edition?: Edition; history: boolean }
export type Form =
  | StoryForm
  | { type: 'combine'; stories: Entry[]; done: () => void }
  | {
      type: 'source' | 'capture' | 'idea' | 'zone' | 'remove' | 'playlist'
      src?: Source
      entry?: Entry
    }
export const NewsContext = createContext<{
  d: Desk
  busy: boolean
  error: string
  open: (x?: Form) => void
  save: (op: string, b: object, message: string, next?: (r: { id: string }) => void) => void
}>(null!)
export const useNews = () => useContext(NewsContext)
export const navigate = (tab: string, id = '') =>
  '#/newsletters?tab=' + tab + (id ? '&id=' + encodeURIComponent(id) : '')
export function Sheet({ title, children, footer, cancelable }: { cancelable?: boolean; title: string; children: ReactNode; footer?: ReactNode }) {
  const { open, error } = useNews()
  return (
    <Dialog.Root open onOpenChange={(v) => !v && open()}>
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" />
        <Dialog.Content className="plan finder pw wide news newsSheet" aria-describedby={undefined}>
          <div className="bar winTitle">
            <Dialog.Title>{title}</Dialog.Title>
            <Dialog.Close asChild>
              <Button variant="ghost" size="icon" aria-label="Close">
                <X />
              </Button>
            </Dialog.Close>
          </div>
          <div className="newsSheetBody">{children}
          {error && (
            <p className="problem" role="alert">
              {error}
            </p>
          )}
          </div>
          {footer && <div className="newsSheetFooter">
            {cancelable && <Dialog.Close asChild><Button variant="outline">Cancel</Button></Dialog.Close>}
            {footer}
          </div>}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
export function External({ href, children }: { href?: string; children: ReactNode }) {
  return href ? (
    <a
      className="link"
      target="_blank"
      rel="noopener noreferrer"
      referrerPolicy="no-referrer"
      href={href}
    >
      {children} ↗
    </a>
  ) : (
    <>{children}</>
  )
}

// Local dialogs keep temporary UI state separate from the editor and its save lifecycle.
export function NewsPanel({ title, trigger, children, footer, label }: {
  title: string
  trigger: ReactNode
  label?: string
  children: ReactNode
  footer?: ReactNode
}) {
  return (
    <Dialog.Root>
      <Dialog.Trigger type="button" className="deskButton" aria-label={label}>{trigger}</Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" />
        <Dialog.Content className="plan finder pw wide news newsSheet deskPanel" aria-describedby={undefined}>
          <div className="bar winTitle">
            <Dialog.Title>{title}</Dialog.Title>
            <Dialog.Close asChild><Button variant="ghost" size="icon" aria-label="Close"><X /></Button></Dialog.Close>
          </div>
          <div className="newsSheetBody">{children}</div>
          {footer && <div className="newsSheetFooter">{footer}</div>}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
export const PanelClose = Dialog.Close

export function headline(value?: string) {
  return (value || 'Untitled release').replace(/&#(?:x27|39);/gi, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&')
}
