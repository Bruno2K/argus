import { type ReactNode } from 'react'
import { ArrowUpRight, X } from 'lucide-react'
import { Button } from '../components/ui/button'
import { workspaceRequest, url } from '../library/common'
export { Button }
export type Source = {
  document: string
  title: string
  version: number
  anchor: string
  excerpt: string
}
export type Draft = { title: string; text: string; rationale: string; kind: 'idea' | 'append' }
export type Review = {
  id: string
  client: string | null
  request: Draft
  state: 'approved' | 'pending' | 'rejected'
  sources: Source[]
  created: string
  decided: string | null
  previous: string | null
  stale: boolean
  result?: { id: string; version?: number }
}
export const choices = {
  read: 'Read and cite',
  idea: 'Read and suggest ideas',
  append: 'Read and suggest additions',
}
export type Client = {
  whole: boolean
  capabilities: string[]
  id: string
  label: string
  permission: keyof typeof choices
  documents: string[]
  folders: string[]
  revoked: string | null
  created: string
}
export type Data = {
  archives: {
    id: string
    title: string
    client: string
    state: string
    target: string
    reason: string
    created: string
    kind: string
  }[]
  clients: Client[]
  reviews: Review[]
  events: { id: string; client: string; action: string; allowed: boolean; created: string }[]
}
export const request = <T,>(op: string, body: object) => workspaceRequest<T>('assistant/' + op, body)
export type Save = (
  op: string,
  body: object,
  then?: (result: { id: string; token?: string }) => void
) => void
export const tabs = { desk: 'Conversation', queue: 'Review', access: 'Access' }
export const route = (tab: keyof typeof tabs) => '#/assistant?tab=' + tab
export function Panel({
  title,
  children,
  action,
}: {
  title: string
  children: ReactNode
  action?: ReactNode
}) {
  return (
    <section className="panel flow">
      <div className="bar">
        <h2>{title}</h2>
        {action}
      </div>
      {children}
    </section>
  )
}
export function Sources({ sources, remove }: { sources: Source[]; remove?: (p: Source) => void }) {
  return (
    <div className="aStack">
      {sources.map((p, i) => (
        <div className="cite" key={p.document + p.anchor}>
          <div className="grow min-w-0">
            <a
              className="link"
              target="_blank"
              rel="noopener noreferrer"
              href={url({ doc: p.document, rev: String(p.version), anchor: p.anchor })}
            >
              [{i + 1}] {p.title} · v{p.version}
              <ArrowUpRight />
            </a>
            <p className="clamp">{p.excerpt || 'Empty passage'}</p>
          </div>
          {remove && (
            <Button
              size="icon"
              variant="ghost"
              aria-label={'Remove citation ' + (i + 1)}
              onClick={() => remove(p)}
            >
              <X />
            </Button>
          )}
        </div>
      ))}
    </div>
  )
}
export function Preview({ value: v, sources }: { value: Draft; sources: Source[] }) {
  const target = sources[0]
  return (
    <div className="flow">
      <div>
        <small className="eyeline">{v.kind === 'idea' ? 'New idea' : 'Append paragraph'}</small>
        <h3>{v.title}</h3>
        <p>{v.rationale}</p>
      </div>
      <Sources sources={sources} />
      <div>
        <small>
          {v.kind === 'idea'
            ? 'Creates one idea with citations. No project or plan.'
            : target.title +
              ' · v' +
              target.version +
              ' → v' +
              (target.version + 1) +
              ' · Existing blocks unchanged'}
        </small>
        <ins>+ {v.text}</ins>
      </div>
    </div>
  )
}
