import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  Button,
  External,
  navigate,
  post,
  stamp,
  useNews,
  type Results,
  type StoryInfo,
  type Entry,
} from './shared'
import { EntryRow } from './Story'
import { Selection } from './Watchlist'
import { useRoute } from '../library/common'

function Analysis({ info, entry, reload }: { info: StoryInfo; entry: Entry; reload: () => void }) {
  const { save, busy } = useNews()
  const latest = info.revisions[0]
  const [edit, set] = useState<{ body: string; base: number }>()
  const [older, more] = useState<StoryInfo['revisions']>([])
  const [next, page] = useState<number | null | undefined>()
  const [error, fail] = useState('')
  const [pending, wait] = useState(false)
  const before = next === undefined ? info.next : next
  async function load() {
    wait(true)
    fail('')
    try {
      const d = await post<StoryInfo>('story', { observation: entry.id, before })
      more([...older, ...d.revisions])
      page(d.next)
    } catch (e) {
      fail((e as Error).message)
    } finally {
      wait(false)
    }
  }
  const stale = edit && edit.base !== (latest?.version || 0)
  return (
    <section className="panel flow">
      <div className="bar">
        <h2>Analysis</h2>
        {info.shareable && entry.data.url && !edit && (
          <Button
            variant="outline"
            onClick={() => set({ body: latest?.body || '', base: latest?.version || 0 })}
          >
            {latest ? 'Revise analysis' : 'Add analysis'}
          </Button>
        )}
      </div>
      {!info.shareable ? (
        <p>Personal reading only. Analysis and agent access are disabled for this source.</p>
      ) : !entry.data.url ? (
        <p>Analysis needs an original link.</p>
      ) : (
        !latest &&
        !edit && (
          <p>
            Add your own interpretation or ask your authorized assistant. Each revision cites this story.
          </p>
        )
      )}
      {edit && (
        <form
          className="flow"
          onSubmit={(e) => {
            e.preventDefault()
            save('analysis', { ...edit, observation: entry.id }, 'Analysis saved.', () => {
              set(undefined)
              more([])
              page(undefined)
            })
          }}
        >
          <label>
            Your analysis
            <textarea
              autoFocus
              rows={7}
              maxLength={6000}
              value={edit.body}
              onChange={(e) => set({ ...edit, body: e.target.value })}
            />
          </label>
          <small>
            Cites {entry.name} · observed {stamp(entry.observed)} · policy v{entry.version}
          </small>
          {stale && (
            <p role="alert">
              A new revision is shown below. Copy any changes you want to keep before reopening the
              editor.
            </p>
          )}
          <div className="actions">
            <Button disabled={!!stale || busy || !edit.body.trim() || latest?.body === edit.body}>
              Save analysis
            </Button>
            <button className="link" type="button" onClick={reload}>
              Check for changes
            </button>
            <button className="link" type="button" onClick={() => set(undefined)}>
              Cancel
            </button>
          </div>
        </form>
      )}
      {[...info.revisions, ...older].map((x, i) => {
        const content = (
          <>
            <p className="newsProse">{x.body}</p>
            <External href={x.url}>{x.publisher}</External> ·{' '}
            <a className="link" href={navigate('story', x.observation)}>
              Cited observation · policy v{x.policy}
            </a>
          </>
        )
        const label = 'Revision ' + x.version + ' · ' + stamp(x.created) + ' · ' + x.actor
        return i ? (
          <details key={x.version}>
            <summary>{label}</summary>
            {content}
          </details>
        ) : (
          <div key={x.version}>
            <small>{label}</small>
            {content}
          </div>
        )
      })}
      {before && (
        <button className="link" disabled={pending} onClick={load}>
          Earlier revisions
        </button>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  )
}
export function Detail({ id, workspace }: { id: string; workspace: string }) {
  const back = useRoute().back
  const { open, busy } = useNews()
  const query = useQuery({
    queryKey: ['news', workspace, 'browse', 'story', id],
    queryFn: () => post<Results>('browse', { view: 'story', id }),
    retry: false,
  })
  const rows = query.data?.items[0],
    x = rows?.[0],
    info = query.data?.detail
  return (
    <div className="reader newsDetail">
      <div className="bar">
        <h1>Story</h1>
        <div className="actions">
          {back?.startsWith('#/newsletters?tab=') && (
            <a className="link" href={back}>
              Back to reading list
            </a>
          )}
          {back === '#/home' && (
            <a className="link" href={back}>
              Back to Home
            </a>
          )}
          <a className="link" href={navigate('latest')}>
            Latest
          </a>
          <a className="link" href={navigate('all')}>
            All releases
          </a>
        </div>
      </div>
      {query.error ? (
        <div role="alert">
          <p>{query.error.message}</p>
          <Button variant="outline" onClick={() => query.refetch()}>
            Retry
          </Button>
        </div>
      ) : !rows || !x || !info ? (
        <p role="status">{query.isPending ? 'Opening story…' : 'This observation is unavailable.'}</p>
      ) : (
        <>
          <Selection>
            <EntryRow rows={rows} history={false} lead detail />
          </Selection>
          <div className="storyContext">
            <Analysis info={info} entry={x} reload={() => void query.refetch()} />
            <div className="flow newsProvenance">
              <section className="panel flow">
                <h2>Source</h2>
                <p>
                  {x.platform} · {x.name} · {x.section}
                </p>
                <p>
                  Published {x.data.published ? stamp(x.data.published) : 'date unavailable'} · observed{' '}
                  {stamp(x.observed)}
                </p>
                {x.data.modified && <p>Updated {stamp(x.data.modified)}</p>}
                <p>
                  {[x.data.author, x.data.category, x.data.tags, x.data.language]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
                <small>
                  {x.reason} · policy v{x.version}
                </small>
                <div className="actions">
                  {x.data.url && <External href={x.data.url}>Open original</External>}
                  <a className="link" href={navigate('history', x.item)}>
                    Source history
                  </a>
                </div>
              </section>
              <section className="panel flow">
                <h2>Ideas &amp; plans</h2>
                {!info.ideas.length && <p>No ideas linked yet.</p>}
                {info.shareable && x.data.url && !info.ideas.length && (
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() =>
                      open({ type: 'combine', stories: [x], done: () => void query.refetch() })
                    }
                  >
                    Capture idea from this story
                  </Button>
                )}
                {info.ideas.map((i) => (
                  <div key={i.id} className="flow">
                    <a
                      className="link"
                      href={
                        '#/projects?tab=Ideas&id=' + i.id + (i.plans.length ? '&view=converted' : '')
                      }
                    >
                      {i.title}
                    </a>
                    {i.plans.map((p) => (
                      <a
                        key={p.id}
                        className="link"
                        href={'#/projects?tab=Plans&mode=planView&id=' + p.id}
                      >
                        Plan · {p.title} · v{p.version}
                      </a>
                    ))}
                  </div>
                ))}
              </section>
            {info.shareable && x.data.url && (
              <a className="link" href={'#/research?observation=' + x.id}>
                Research this story
              </a>
            )}
            </div>
          </div>
        </>
      )}
    </div>
  )
}
