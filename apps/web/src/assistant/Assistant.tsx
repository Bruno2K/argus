import { useState, useEffect } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { RefreshCw, ShieldCheck } from 'lucide-react'
import { api, workspaceRequest, useRoute, type Catalog } from '../library/common'
import { Button, tabs, route, request, type Save, type Data } from './shared'
import { Desk } from './Desk'
import { Archives } from './Permissions'
import { Access } from './Access'
import { Queue } from './Queue'
import '../projects/projects.css'
import './assistant.css'

export default function Assistant({ workspace }: { workspace: string }) {
  const { tab } = useRoute()
  const selected = tab === 'access' || tab === 'queue' ? tab : 'desk'
  const cache = useQueryClient()
  const dashboard = useQuery({
    queryKey: ['assistant', workspace],
    queryFn: () => workspaceRequest<Data>('assistant'),
    staleTime: 0,
  })
  const catalog = useQuery({
    queryKey: ['library', workspace],
    queryFn: () => api<Catalog>(),
    staleTime: 0,
  })
  const [busy, setBusy] = useState(false),
    [error, fail] = useState(''),
    [message, tell] = useState('')
  useEffect(() => {
    fail('')
    tell('')
  }, [selected])
  const data = dashboard.data,
    c = catalog.data
  async function refresh() {
    await Promise.all([dashboard.refetch(), catalog.refetch()])
  }
  const save: Save = async (op, b, then) => {
    if (busy) return
    setBusy(true)
    fail('')
    tell('')
    try {
      const result = await request<{ id: string; token?: string }>(op, b)
      then?.(result)
      if (op === 'approve' || op === 'archive-decision')
        for (const key of ['library', 'planning', 'reading', 'home'])
          await cache.invalidateQueries({ queryKey: [key] })
      tell(
        (
          {
            approve: 'Published after review.',
            reject: 'Proposal rejected.',
            retry: 'New review requested.',
            revoke: 'Access revoked.',
            propose: 'Sent for review.',
          } as Record<string, string>
        )[op] ?? ''
      )
    } catch (e) {
      fail((e as Error).message)
    } finally {
      await dashboard.refetch()
      setBusy(false)
    }
  }
  if (!data || !c || dashboard.error || catalog.error)
    return dashboard.error || catalog.error ? (
      <section className="empty">
        <h2>Assistant unavailable</h2>
        <Button onClick={refresh}>Retry</Button>
      </section>
    ) : (
      <p role="status">Opening assistant…</p>
    )
  const props = { c, data, busy, save }
  const pending =
    data.archives.filter((a) => a.state === 'pending').length +
    data.reviews.filter((x) => x.state === 'pending').length
  return (
    <div className="plan assistant">
      <div className="bar">
        <div>
          <small className="eyeline">
            <ShieldCheck /> Private workspace
          </small>
          <h1>Assistant</h1>
        </div>
        <Button variant="outline" size="sm" disabled={busy} onClick={refresh}>
          <RefreshCw />
          Refresh
        </Button>
      </div>
      <nav aria-label="Assistant" className="ptabs">
        {(Object.keys(tabs) as (keyof typeof tabs)[]).map((k) => (
          <a key={k} href={route(k)} aria-current={selected === k ? 'page' : undefined}>
            {tabs[k]}
            {k === 'queue' && pending > 0 ? ' (' + pending + ')' : ''}
          </a>
        ))}
      </nav>
      {error && (
        <p className="problem" role="alert">
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="call">
          {message}
        </p>
      )}
      <div hidden={selected !== 'desk'}>
        <Desk {...props} />
      </div>
      {selected === 'queue' && (
        <div className="aStack">
          <Archives {...props} />
          <Queue {...props} />
        </div>
      )}
      {selected === 'access' && <Access {...props} />}
    </div>
  )
}
