import { ResourceSelect, documentOptions } from '../components/ui/resource-picker'
import { useState, useEffect } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '../components/ui/button'
import { api, workspaceRequest, useRoute, type Catalog, type Route } from '../library/common'
import Adoption from './Adoption'
import './research.css'

import { ArrowLeft, BookOpen, History, SquarePen, ClipboardCheck } from 'lucide-react'
import { Article, Claims, Evidence } from './Article'
import { Compose } from './Compose'
import { Notebook } from './Notebook'
import { link, type Report, type Event, type Save, type Index } from './model'
const read = (body: object) => workspaceRequest<Index>('research/list', body)
export default function Research({ workspace }: { workspace: string }) {
  const r = useRoute(),
    client = useQueryClient()
  const [error, fail] = useState(''),
    [busy, wait] = useState(false)
  const q = useQuery({
    queryKey: ['research', workspace, r.report, r.doc, r.observation, r.thread],
    queryFn: () =>
      read({ report: r.report, document: r.doc, observation: r.observation, thread: r.thread }),
    refetchOnWindowFocus: false,
    retry: false,
  })
  const events = q.data?.history,
    latest = events?.[0],
    current = r.v ? events?.find((e) => e.seq === Number(r.v)) : latest
  const start = r.doc || r.observation || r.new
  useEffect(() => {
    window.scrollTo(0, 0)
    fail('')
  }, [r.report, r.v, r.thread, r.new, r.doc, r.adoption, r.observation, current?.seq])
  useEffect(() => {
    if (error) document.querySelector('.research [role="alert"]')?.scrollIntoView()
  }, [error])
  const save: Save = async (op, value = {}) => {
    if (busy) return
    wait(true)
    fail('')
    try {
      const x = await workspaceRequest<Event>('research/' + op, {
        ...(current ? { report: current.report, base: current.seq } : {}),
        ...value,
      })
      await Promise.all(
        ['research', 'news', 'planning', 'library'].map((k) =>
          client.invalidateQueries({ queryKey: [k] })
        )
      )
      location.hash = link(x.report)
    } catch (e) {
      fail((e as Error).message)
    } finally {
      wait(false)
    }
  }
  return (
    <div className="research">
      {!r.report && (r.thread || start || r.adoption) && (
        <a href="#/research" className="rBack">
          <ArrowLeft size={16} />
          All reports
        </a>
      )}
      {error && <p role="alert">{error}</p>}
      {r.adoption ? (
        <Adoption />
      ) : q.error ? (
        <div role="alert">
          <p>{q.error.message}</p>
          <Button variant="outline" onClick={() => q.refetch()}>
            Retry
          </Button>
        </div>
      ) : !q.data ? (
        <p role="status">Opening research…</p>
      ) : (
        <fieldset disabled={busy}>
          {r.report ? (
            current ? (
              <ReportView
                key={current.report + current.seq}
                event={current}
                history={events!}
                save={save}
              />
            ) : (
              <p>Revision unavailable.</p>
            )
          ) : (
            <>
              {start && <Start key={JSON.stringify(r)} r={r} save={save} />}
              <Notebook rows={q.data.rows} related={!!start} thread={r.thread} />
            </>
          )}
        </fieldset>
      )}
    </div>
  )
}
function Start({ r, save }: { r: Route; save: Save }) {
  const { data, error } = useQuery({
    queryKey: ['research', 'sources', r.observation],
    queryFn: async () => ({
      catalog: await api<Catalog>(),
      story: r.observation
        ? await workspaceRequest<{ title: string; publisher: string }>('news/story', {
            observation: r.observation,
          })
        : null,
    }),
  })
  const [refs, set] = useState(r.doc ? [r.doc] : r.observation ? [] : [''])
  if (!data) return <p>{error?.message || 'Opening sources…'}</p>
  const docs = data.catalog.docs
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        const f = new FormData(e.currentTarget)
        void save('start', {
          topic: f.get('topic'),
          question: f.get('question'),
          scope: f.get('scope'),
          output: f.get('output'),
          observation: r.observation,
          refs: refs.map((document, i) => ({
            document,
            version: i === 0 && r.doc ? Number(r.rev) : docs.find((d) => d.id === document)?.head,
            anchor: i === 0 ? r.anchor : undefined,
            note: f.get('note' + i),
          })),
        })
      }}
    >
      <h1>New research request</h1>
      <section>
        <label>
          Topic
          <input name="topic" required maxLength={120} list="topics" />
        </label>
        <datalist id="topics">
          {data.catalog.nodes
            .filter((n) => n.parent === data.catalog.nodes.find((a) => a.system_key === 'Research')?.id)
            .map((n) => (
              <option key={n.id}>{n.name}</option>
            ))}
        </datalist>
        <label>
          Question
          <textarea name="question" required maxLength={500} />
        </label>
        <div className="pair">
          <label>
            Scope
            <textarea name="scope" required maxLength={1500} />
          </label>
          <label>
            Intended output
            <input name="output" required maxLength={160} defaultValue="Cited report" />
          </label>
        </div>
      </section>
      <section>
        <h2>Pinned sources</h2>
        <p>
          Starting a request files the references in a dated Research thread. No external requests are
          made.
        </p>
        {data.story && (
          <strong>
            {data.story.title} · {data.story.publisher} · Metadata only
          </strong>
        )}
        {refs.map((id, i) => (
          <div className="pair" key={i}>
            {i === 0 && r.doc ? (
              <a
                href={
                  '#/documents?doc=' + r.doc + '&rev=' + r.rev + (r.anchor ? '&anchor=' + r.anchor : '')
                }
              >
                {docs.find((d) => d.id === id)?.title} · v{r.rev}
                {r.anchor ? ' · Selected passage' : ''}
              </a>
            ) : (
              <ResourceSelect
                label={'Document ' + (i + 1)}
                required
                value={id}
                options={documentOptions(docs)}
                onChange={(id) => set(refs.map((v, j) => (j === i ? id : v)))}
                placeholder="Choose a published document"
              />
            )}
            <label>
              Evidence note
              <textarea name={'note' + i} required maxLength={1500} />
            </label>
          </div>
        ))}
        <div className="actions">
          {refs.length < 12 - Number(!!r.observation) && (
            <Button type="button" variant="outline" onClick={() => set([...refs, ''])}>
              Add source
            </Button>
          )}
          {refs.length > Number(!r.observation) && (
            <Button type="button" variant="ghost" onClick={() => set(refs.slice(0, -1))}>
              Remove last
            </Button>
          )}
          <Button>Start research</Button>
        </div>
      </section>
    </form>
  )
}

function ReportView({ event, history, save }: { event: Event; history: Event[]; save: Save }) {
  const { data: d, seq, report } = event
  const active = history[0].seq === seq
  const editable = active && !d.pending
  const [mode, set] = useState(editable && !d.claims.length ? 'edit' : 'read')
  function select(view: string) {
    set(view)
    window.scrollTo(0, 0)
  }
  const controls = [
    { key: 'read', name: 'Read', icon: BookOpen },
    { key: 'review', name: d.pending ? 'Review proposal' : 'Review', icon: ClipboardCheck },
    { key: 'history', name: 'History', icon: History },
    ...(editable ? [{ key: 'edit', name: 'Edit', icon: SquarePen }] : []),
  ]
  return (
    <>
      {mode !== 'edit' && (
        <div className="rBar rControls">
          <a className="rBack" href="#/research">
            <ArrowLeft size={16} />
            All reports
          </a>
          <nav aria-label="Report views">
            {controls.map(({ key, name, icon: Icon }) => (
              <Button
                key={key}
                variant="ghost"
                size="sm"
                aria-pressed={mode === key}
                onClick={() => select(key)}
              >
                <Icon size={15} />
                {name}
              </Button>
            ))}
          </nav>
        </div>
      )}
      {!active && (
        <p className="rNotice">
          Historical revision v{seq} · <a href={link(report)}>Open latest</a>
        </p>
      )}
      {mode === 'edit' && editable && <Compose d={d} save={save} cancel={() => select('read')} />}
      {mode === 'read' && !!d.claims.length && (
        <div className="actions rReaderActions">
          {d.idea ? (
            <a href={'#/projects?tab=Ideas&id=' + d.idea}>Open linked idea</a>
          ) : (
            active && (
              <Button variant="outline" size="sm" onClick={() => select('review')}>
                {d.approved ? 'Create idea from report' : 'Review before creating an idea'}
              </Button>
            )
          )}
        </div>
      )}
      {mode === 'read' &&
        (d.claims.length ? (
          <Article event={event} />
        ) : (
          <div className="rEmpty">
            <h2>{d.question}</h2>
            <p>{d.scope}</p>
            <p>Findings have not been saved yet.</p>
            <Evidence d={d} />
          </div>
        ))}
      {mode === 'history' && (
        <section>
          <h2>Revision history</h2>
          {history.map((h) => (
            <a className="record" href={link(report, h.seq)} key={h.seq} onClick={() => select('read')}>
              v{h.seq} · {h.action} · {new Date(h.created).toLocaleString()}
              <small>{h.actor}</small>
            </a>
          ))}
        </section>
      )}
      {mode === 'review' && (
        <div className="rReview">
          <h1>Review report</h1>
          <section>
            <h2>{d.question}</h2>
            <p>{d.scope}</p>
            <small>
              {d.output} · v{seq}
            </small>
            {d.conclusion && (
              <>
                <h3>Conclusion</h3>
                <p>{d.conclusion}</p>
              </>
            )}
            <div className="actions">
              {editable && !!d.claims.length && !d.approved && (
                <Button onClick={() => save('approve')}>Approve &amp; freeze PDF</Button>
              )}
              {d.approved && (
                <a href={'/api/research/' + report + '/' + d.approved + '/pdf'}>
                  Download private PDF · v{d.approved}
                </a>
              )}
            </div>
            {d.idea ? (
              <a href={'#/projects?tab=Ideas&id=' + d.idea}>Open proposed idea</a>
            ) : (
              d.approved &&
              editable && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault()
                    void save('idea', { title: new FormData(e.currentTarget).get('title') })
                  }}
                >
                  <label>
                    Idea title
                    <input name="title" required maxLength={160} />
                  </label>
                  <Button variant="outline">Propose idea</Button>
                </form>
              )
            )}
          </section>
          {active && <Assist report={d} save={save} />}
          <section>
            <h2>Supporting claims</h2>
            <Claims d={d} />
          </section>
          <section>
            <h2>Pinned sources</h2>
            <Evidence d={d} />
          </section>
        </div>
      )}
    </>
  )
}
function Assist({ report: d, save }: { report: Report; save: Save }) {
  const p = d.pending
  return (
    <details open={!!p}>
      <summary>Assisted research</summary>
      {p ? (
        <>
          <p>
            {p.client ? 'Assistant proposal' : 'Local test'} ·{' '}
            {p.text || 'Queued locally. No provider has run.'}
          </p>
          <div className="actions">
            {p.state === 'queued' ? (
              <Button onClick={() => save('run')}>Run test provider</Button>
            ) : (
              <>
                <Button onClick={() => save('accept')}>Use as draft conclusion</Button>
                <Button variant="outline" onClick={() => save('reject')}>
                  Reject proposal
                </Button>
              </>
            )}
            <Button variant="ghost" onClick={() => save('cancel')}>
              Cancel request
            </Button>
          </div>
        </>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            const f = new FormData(e.currentTarget)
            void save('assist', {
              options: {
                provider: f.get('provider'),
                budget: Number(f.get('budget')),
                selected: f.getAll('ref').map(Number),
              },
            })
          }}
        >
          <p>
            The test provider receives the question and only selected titles and versions. No spending or
            external inference.
          </p>
          {d.refs.map((x, i) => (
            <label className="choice" key={x.link}>
              <input type="checkbox" name="ref" value={i + 1} />
              Permit [{i + 1}] {x.title}
            </label>
          ))}
          <div className="pair">
            <label>
              Provider
              <select name="provider">
                <option value="test">Local test</option>
                <option value="live">Live · unavailable</option>
              </select>
            </label>
            <label>
              Reference budget
              <input type="number" name="budget" min="0" max="12" defaultValue="1" />
            </label>
          </div>
          <Button variant="outline">Queue request</Button>
        </form>
      )}
    </details>
  )
}
