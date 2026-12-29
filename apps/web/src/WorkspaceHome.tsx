import { useQuery } from '@tanstack/react-query'
import {
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  FileText,
  FolderOpen,
  Inbox,
  NotebookPen,
  Search,
} from 'lucide-react'
import type { HomeData } from '../../api/src/planning/model'
import { Headlines } from './news/Headlines'
import { Button } from './components/ui/button'
import { searchPath } from './WorkspaceSearch'
import { url } from './library/common'
import { path } from './projects/shared'

const date = (value: string) =>
  new Date(value).toLocaleDateString('en-US', {
    day: 'numeric',
    month: 'short',
    ...(new Date(value).getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }),
  })
export function WorkspaceHome({ name, workspace }: { name: string; workspace: string }) {
  const { data, error, refetch } = useQuery<HomeData>({
    queryKey: ['home', workspace],
    staleTime: 0,
    gcTime: 0,
    queryFn: async ({ signal }) => {
      const res = await fetch('/api/home', { signal, cache: 'no-store' })
      if (!res.ok) throw Error('Could not load your workspace activity.')
      return res.json()
    },
  })
  return (
    <div className="workspaceHome">
      <section className="hero">
        <div className="hero-text">
          <span className="row">
            <CalendarDays />
            {new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}
          </span>
          <h1>
            Welcome back, <em>{name}.</em>
          </h1>
          <form
            role="search"
            onSubmit={(e) => {
              e.preventDefault()
              const q = String(new FormData(e.currentTarget).get('q')).trim()
              location.hash = searchPath({ q })
            }}
          >
            <Search aria-hidden="true" />
            <input
              type="search"
              name="q"
              maxLength={180}
              aria-label="Search workspace"
              placeholder="Search documents, research and projects…"
            />
            <Button size="icon" aria-label="Search records">
              <ArrowRight />
            </Button>
          </form>
        </div>
      </section>
      <nav className="homeTools" aria-label="Library shortcuts">
        <a href={url({ folder: 'inbox' })}>
          <Inbox /> Inbox {data && <b>{data.counts.inbox}</b>}
        </a>
        <a href={url()}>
          <FolderOpen /> Collections
        </a>
        <a href={path({ mode: 'idea' })}>
          <NotebookPen /> Capture idea
        </a>
      </nav>
      {error && (
        <div role="alert">
          <p>
            {data ? 'Recent activity may be out of date.' : 'Could not load your workspace activity.'}
          </p>
          <Button variant="outline" onClick={() => refetch()}>
            Retry
          </Button>
        </div>
      )}
      {!data && !error && <p role="status">Loading recent activity…</p>}
      <div className="homeBriefing">
        <div className="homeReading">
          <Headlines workspace={workspace} />
          {data && (
          <section>
            <div className="homeHeading">
              <h2>Recent documents</h2>
              <a href={url()}>
                All documents <ArrowRight />
              </a>
            </div>
            <div className="homeDocs">
              {data.recent.map((doc) => {
                const Icon = doc.kind === 'Page' ? FileText : NotebookPen
                const prefix = doc.folder && doc.folder + ' · '
                const title =
                  prefix && doc.title.startsWith(prefix) ? doc.title.slice(prefix.length) : doc.title
                return (
                  <a key={doc.id} href={url({ doc: doc.id })} className="homeDoc">
                    <span className="homeGlyph">
                      <Icon />
                    </span>
                    <span>
                      <b title={doc.title}>{title || doc.title}</b>
                      <small>
                        {doc.folder || doc.kind} · v{doc.head}
                      </small>
                    </span>
                    <time dateTime={doc.created} title={new Date(doc.created).toLocaleString()}>
                      {date(doc.created)}
                    </time>
                  </a>
                )
              })}
              {!data.recent.length && <p>Open Documents to create your first page or capture a note.</p>}
            </div>
          </section>
          )}
        </div>
        <div className="homeWork">
      {data && (
        <section className="homeResume">
          <div className="homeHeading">
            <h2>Research to revisit</h2>
            <a href="#/research">
              All reports <ArrowRight />
            </a>
          </div>
          {data.research.length ? (
            <div className="homeDocs">
              {data.research.map((report) => (
                <a key={report.report} className="homeDoc" href={'#/research?report=' + report.report}>
                  <span className="homeGlyph">
                    <NotebookPen />
                  </span>
                  <span>
                    <b>{report.title}</b>
                    <small>
                      {report.pending
                        ? 'Review requested'
                        : report.approved
                          ? 'Approved'
                          : 'In progress'}{' '}
                      · v{report.seq}
                    </small>
                  </span>
                  <time dateTime={report.created}>{date(report.created)}</time>
                </a>
              ))}
            </div>
          ) : (
            <p>Start a report from a document, passage or news story.</p>
          )}
        </section>
      )}
          {data && (
          <section>
            <div className="homeHeading">
              <h2>Project progress</h2>
              <a href={path({})}>
                All projects <ArrowRight />
              </a>
            </div>
            {data.projects.map((p) => (
              <article className="homeProject" key={p.id}>
                <a href={path({ project: p.id })} className="projectJump">
                  <small>
                    {p.domain} · Updated {date(p.updated)}
                  </small>
                  <h3>
                    {p.name} <ArrowUpRight />
                  </h3>
                </a>
                {p.total > 0 ? (
                  <>
                    <div className="homeRatio">
                      <span>
                        {p.done} of {p.total} items accepted
                      </span>
                      <b>{Math.round((p.done * 100) / p.total)}%</b>
                    </div>
                    <progress value={p.done} max={p.total} aria-label={p.name + ' accepted items'} />
                  </>
                ) : (
                  <p>No approved work items yet.</p>
                )}
                {p.next && (
                  <p className="homeNext">
                    <small>Next available · {p.next.status}</small>
                    <a
                      href={path({
                        project: p.id,
                        road: p.next.road,
                        level: 'Items',
                        mode: 'detail',
                        id: p.next.id,
                      })}
                    >
                      {p.next.name}
                    </a>
                  </p>
                )}
                {!p.next && p.total > p.done && (
                  <p>No unblocked item is ready. Review dependencies and blockers.</p>
                )}
                <div className="projectShortcuts">
                  {p.review > 0 && (
                    <a href={path({ project: p.id, level: 'Items', metric: 'review' })}>
                      {p.review} to review
                    </a>
                  )}
                  {p.blocked > 0 && (
                    <a
                      className="blocked"
                      href={path({ project: p.id, level: 'Items', metric: 'blocked' })}
                    >
                      {p.blocked} blocked
                    </a>
                  )}
                  <a href={path({ project: p.id, level: 'Milestones' })}>Milestones</a>
                  <a href={url({ folder: p.topic })}>Documents</a>
                </div>
              </article>
            ))}
            {!data.projects.length && (
              <div className="homeProject">
                <p>Start a project to track milestones and keep related documents together.</p>
                <a className="projectJump" href={path({ mode: 'project' })}>
                  New project <ArrowRight />
                </a>
              </div>
            )}
          </section>
          )}
        </div>
      </div>
    </div>
  )
}
