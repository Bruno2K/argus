import { useState, useEffect, useRef } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Plus,
  RefreshCw,
} from 'lucide-react'
import { useRoute, workspaceRequest } from '../library/common'
import { NewsContext, Button, post, navigate, type Form, type Desk } from './shared'
import { Compose } from './Watchlist'
import { Detail } from './Detail'
import { Reader } from './Reader'
import { StoryActions } from './Story'
import { Editor } from './Editor'
import { Registry } from './Registry'
import '../projects/projects.css'
import './news.css'
import './publication.css'
import './controls.css'
import './paging.css'
const tabs = [
  ['latest', 'Latest'],
  ['edition', 'Daily edition'],
  ['all', 'All releases'],
  ['saved', 'Saved'],
  ['watch', 'Watchlist'],
  ['sources', 'Sources'],
  ['coverage', 'Coverage'],
] as const
function SectionLinks({ section }: { section: string }) {
  return (
    <div className="newsSectionLinks">
      {tabs.map(([key, label]) => (
        <a
          key={key}
          href={navigate(key)}
          aria-current={section === key ? 'page' : undefined}
          onClick={(event) => event.currentTarget.closest('details')?.removeAttribute('open')}
        >
          {label}
        </a>
      ))}
    </div>
  )
}
export default function Newsletters({ workspace }: { workspace: string }) {
  const r = useRoute(),
    tab = [...tabs.map((x) => String(x[0])), 'run', 'history', 'story'].includes(r.tab)
      ? r.tab
      : 'edition'
  const cache = useQueryClient()
  const [form, set] = useState<Form>(),
    [busy, wait] = useState(false),
    [error, fail] = useState(''),
    [message, tell] = useState('')
  const query = useQuery({
    queryKey: ['news', workspace, 'desk'],
    queryFn: () => workspaceRequest<Desk>('news'),
    retry: false,
    refetchInterval: (q) =>
      q.state.data?.sources.some((x) => x.busy || x.status === 'Checking') ? 4000 : 60000,
  })
  const d = query.data
  const last = d?.runs[0]?.finished
  useEffect(() => {
    if (last) void cache.invalidateQueries({ queryKey: ['news', workspace, 'browse'] })
  }, [last, workspace, cache])
  useEffect(() => {
    set(undefined)
    tell('')
    fail('')
  }, [tab, r.id])
  useEffect(() => {
    if (!message) return
    const timer = setTimeout(() => tell(''), 3200)
    return () => clearTimeout(timer)
  }, [message])
  // A sheet may open a second sheet. Return to the original story after both close.
  const returnTo = useRef<HTMLElement | null>(null)
  useEffect(() => {
    if (!form && returnTo.current) {
      returnTo.current.focus({ preventScroll: true })
      returnTo.current = null
    }
  }, [form])
  const open = (x?: Form) => {
    if (x && !form && document.activeElement instanceof HTMLElement)
      returnTo.current = document.activeElement
    set(x)
    tell('')
    fail('')
  }
  const refresh = () => cache.invalidateQueries({ queryKey: ['news', workspace] })
  async function save(op: string, b: object, msg: string, next?: (r: { id: string }) => void) {
    if (busy) return
    wait(true)
    tell('')
    fail('')
    try {
      const value = await post<{ id: string }>(op, b)
      await refresh()
      if (op === 'act' || op === 'combine')
        for (const key of ['planning', 'library', 'home'])
          void cache.invalidateQueries({ queryKey: [key] })
      set(undefined)
      tell(msg)
      next?.(value)
    } catch (e) {
      fail((e as Error).message)
    } finally {
      wait(false)
    }
  }
  if (!d)
    return query.error ? (
      <p role="alert">
        {query.error.message} <Button onClick={() => query.refetch()}>Retry</Button>
      </p>
    ) : (
      <p role="status">Opening newsletters…</p>
    )
  const reading = ['latest', 'story', 'edition', 'all', 'saved', 'watch'].includes(tab)
  const section = tab === 'run' ? 'coverage' : tab === 'history' || tab === 'story' ? 'all' : tab
  return (
    <NewsContext.Provider value={{ d, busy, error, open, save }}>
      <div data-paged={['latest','all','watch','saved','sources','coverage','history','run'].includes(tab)} className={reading ? 'plan news newsDesk reading' : 'plan news newsDesk'}>
        <nav className="newsSections" aria-label="Newsletters">
          <label className="phoneSections">Section
            <select aria-label="Newsletter section" value={tab} onChange={event => { location.hash = navigate(event.target.value) }}>
              {!tabs.some(([key]) => key === tab) && <option disabled value={tab}>
                {tab === 'story' ? 'Story' : tab === 'run' ? 'Selection log' : 'Observation history'}
              </option>}
              {tabs.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </label>
          <div className="newsWideSections"><SectionLinks section={section} /></div>
        </nav>
        {!reading && !['sources','coverage'].includes(tab) && (
          <div className="bar newsAdminActions">
            <div className="actions">
              <Button size="icon" variant="outline" aria-label="Refresh view" onClick={() => refresh()}>
                <RefreshCw />
              </Button>
              <Button variant="outline" onClick={() => open({ type: 'capture' })}>
                Add reference
              </Button>
              <Button onClick={() => open({ type: 'source' })}>
                <Plus />
                Add source
              </Button>
            </div>
          </div>
        )}
        {message && (
          <p role="status" className={reading ? 'readerToast' : 'call'}>
            {message}
          </p>
        )}
        {!form && error && (
          <p role="alert" className="problem">
            {error}
          </p>
        )}
        {tab === 'sources' || tab === 'coverage' ? (
          <Registry refresh={refresh} key={tab} coverage={tab === 'coverage'} />
        ) : tab === 'story' ? (
          <Detail key={r.id} id={r.id} workspace={workspace} />
        ) : (
          <Reader workspace={workspace} tab={tab} id={r.id} key={tab + r.id} />
        )}
        {form?.type === 'story' ? (
          <StoryActions {...form} />
        ) : form?.type === 'combine' ? (
          <Compose {...form} />
        ) : (
          form && <Editor form={form} />
        )}
      </div>
    </NewsContext.Provider>
  )
}
