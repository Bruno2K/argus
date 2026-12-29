import { useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ArrowLeft,
  ArrowUpRight,
  CheckCircle2,
  Download,
  FileText,
  GitPullRequest,
  Plus,
  Flag,
  Layers3,
  AlertCircle,
  ClipboardCheck,
} from 'lucide-react'
import { useRoute } from '../library/common'
import {
  PlanningContext,
  getData,
  head,
  go,
  path,
  short,
  status,
  stamp,
  useP,
  useNav,
  Button,
  Window,
  Pages,
  Pick,
  accepted,
  type Dataset,
  type Project,
  type Roadmap,
} from './shared'
import { Brief } from './Brief'
import { Portfolio, ProjectForm, PlanForm, IdeaForm, PlanDetails } from './Portfolio'
import { Builder, Review } from './Studio'
import { Views, Progress } from './Views'
import { Milestones, milestoneGroups } from './Milestones'
import { overviewScope, planningRows } from './scope'
import './projects.css'

export function Projects({ workspace }: { workspace: string }) {
  const r = useRoute(),
    client = useQueryClient()
  // Reflect plans created by an attached client without interrupting open forms.
  const watchingIdeas = r.tab === 'Ideas' && !r.mode && !r.project
  const query = useQuery<Dataset>({
    queryKey: ['planning', workspace],
    queryFn: () => getData(),
    staleTime: 0,
    refetchOnWindowFocus: watchingIdeas,
    refetchInterval: watchingIdeas ? 30000 : false,
  })
  const [busy, wait] = useState(false),
    [error, fail] = useState('')
  useEffect(() => fail(''), [location.hash])
  const d = query.data
  if (query.error)
    return (
      <section className="empty">
        <h2>Planning unavailable</h2>
        <p>{query.error.message}</p>
        <Button onClick={() => query.refetch()}>Retry</Button>
      </section>
    )
  if (!d) return <p role="status">Opening projects…</p>
  const project = d.projects.find((x) => x.id === r.project)
  const road =
    project &&
    (r.road ? d.roadmaps.find((x) => x.project === project.id && x.id === r.road) : head(d, project.id))
  if ((r.project && !project) || (r.road && !road))
    return (
      <section className="empty">
        <h2>Access denied or record unavailable</h2>
        <a href="#/projects">Return to Projects</a>
      </section>
    )
  async function save(op: string, body: object, next?: (result: any) => void) {
    if (busy) return
    wait(true)
    fail('')
    try {
      const response = await getData(op, body)
      await client.invalidateQueries({ queryKey: ['planning', workspace] })
      if (['project', 'brief', 'approve'].includes(op))
        client.removeQueries({ queryKey: ['library', workspace] })
      next?.(response)
    } catch (e) {
      fail((e as Error).message)
      await query.refetch()
    } finally {
      wait(false)
    }
  }
  const plan = d.plans.find((x) => x.id === r.id)
  return (
    <PlanningContext.Provider value={{ r, d, busy, save, error, fail }}>
      <div className={project ? 'plan projectWorkspace' : 'plan projectPortfolio'}>
        {!r.mode && error && (
          <div className="problem" role="alert">
            {error}
          </div>
        )}
        {project ? (
          <ProjectScreen project={project} road={road} />
        ) : (
          <>
            <Portfolio key={r.tab} />
            {(!r.tab || r.tab === 'Projects') && <Views />}
          </>
        )}
        <div key={r.mode + r.id}>
          {r.mode === 'project' && <ProjectForm />}
          {r.mode === 'idea' && <IdeaForm />}
          {r.mode === 'plan' && <PlanForm />}
          {r.mode === 'planView' && (
            <Window title={plan?.fields.Title || 'Plan unavailable'} wide>
              {plan && <PlanDetails plan={plan} />}
            </Window>
          )}
          {r.mode === 'builder' && <Builder />}
          {r.mode === 'review' && <Review />}
        </div>
      </div>
    </PlanningContext.Provider>
  )
}

function ProjectScreen({ project: p, road }: { project: Project; road?: Roadmap }) {
  const { d, r } = useP(),
    { open } = useNav()
  const versions = d.roadmaps.filter((x) => x.project === p.id)
  const active = !road || road.id === versions[0]?.id
  const tab = r.level || 'Overview'
  const scope = overviewScope(road, r)
  const proposed = d.proposals.filter(
    (x) => x.project === p.id && x.base === (road?.id ?? null) && ['Pending', 'Needs review'].includes(status(d, x))
  )
  return (
    <>
      <div className="bar projectTop">
        <a className="link" href="#/projects">
          <ArrowLeft />
          All projects
        </a>
        <div className="actions">
          {tab !== 'Overview' && tab !== 'Roadmaps' && versions.length > 0 && (
            <select
              aria-label="Roadmap version"
              value={r.road || ''}
              onChange={(e) => go({ project: p.id, road: e.target.value, level: tab, view: r.view })}
            >
              <option value="">Active · v{versions[0].version}</option>
              {versions.slice(1).map((v) => (
                <option key={v.id} value={v.id}>
                  Roadmap v{v.version}
                </option>
              ))}
            </select>
          )}
          {road && (
            <a className="link" href={'/api/planning/export/' + road.id} download>
              <Download />
              Export
            </a>
          )}
        </div>
      </div>
      <div className="bar projectHeading">
        <div>
          <small className="eyeline">
            {p.domain} · {short(p.id)}
          </small>
          <h1>{p.name}</h1>
        </div>
        {active && (
          <Button onClick={() => open('builder')}>
            <Plus />
            {road ? 'Propose change' : 'Propose roadmap'}
          </Button>
        )}
      </div>
      {!active && (
        <p className="call">
          Historical scope and activity through v{road?.version}.{' '}
          <a className="link" href={path({ project: p.id })}>
            Return to active roadmap
          </a>
        </p>
      )}
      <nav className="ptabs projectTabs" aria-label="Project planning">
        {['Overview', 'Roadmaps', 'Milestones', 'Sprints', 'Items'].map((k) => (
          <a
            key={k}
            aria-current={k === tab ? 'page' : undefined}
            href={path({ project: p.id, level: k, road: k === 'Roadmaps' ? '' : r.road, view: r.view })}
          >
            {k}
          </a>
        ))}
      </nav>
      {tab === 'Overview' ? (
        <Dashboard key={[p.id, road?.id, scope.kind, scope.selection].join(':')} p={p} road={road} />
      ) : tab === 'Milestones' ? (
        <Milestones project={p} road={road} active={active} />
      ) : (
        <Views project={p} road={road} />
      )}
      {tab === 'Overview' && scope.kind === 'Roadmap' && proposed.length > 0 && (
        <section className="panel">
          <h3>Awaiting review</h3>
          {proposed.map((x) => (
            <button key={x.id} className="line bar" onClick={() => open('review', x.id)}>
              {x.reason}
              <span className="pill">{status(d, x)}</span>
            </button>
          ))}
        </section>
      )}
    </>
  )
}

function Dashboard({ p, road }: { p: Project; road?: Roadmap }) {
  const { d, r } = useP(),
    { open } = useNav()
  const [page, jump] = useState(1)
  const { kind, milestone, sprint, backlog, selection, parent } = overviewScope(road, r)
  const params = {
    project: p.id,
    road: r.road || '',
    level: 'Items',
    sprint: kind === 'Sprint' ? selection : '',
    milestone: kind === 'Milestone' ? selection : '',
  }
  const hasScope = kind === 'Roadmap' || !!selection
  const items = hasScope ? planningRows(d, params) : []
  const totals = { done: items.filter((x) => x.done).length, total: items.length }
  const sprints = hasScope ? planningRows(d, { ...params, level: 'Sprints' }) : []
  const allMilestones = road ? milestoneGroups(d, p, road) : []
  const milestones = kind === 'Roadmap' ? allMilestones : allMilestones.filter((m) => m.id === (milestone ?? parent)?.id)
  const versions = d.roadmaps.filter((x) => x.project === p.id)
  const navigation = { project: p.id, road: r.road, level: 'Overview' }
  const changeScope = (value: string) => go({
    ...navigation,
    scopeKind: kind,
    ...(kind === 'Roadmap' ? { road: value } : kind === 'Milestone' ? { milestone: value } : { sprint: value }),
  })
  const scopeName = milestone?.name ?? sprint?.name ?? (backlog ? 'Unscheduled backlog' : road && kind === 'Roadmap' ? 'Roadmap v' + road.version : 'No ' + kind.toLowerCase() + ' selected')
  const plans = d.plans.filter((x) => road?.scope.plans.includes(x.id))
  const sources = new Set(
    d.ideas
      .filter((i) => plans.some((v) => v.ideas.includes(i.id)))
      .flatMap((i) => i.pins.map((pin) => pin.document))
  )
  const decisions = d.decisions.filter(
    (x) => !!road && (road.proposal === x.proposal || d.proposals.some((a) => a.id === x.proposal && a.project === p.id && a.base === road.id))
  )
  const metric = (name: string, key: string, count: number, Icon: typeof Layers3) => (
    <a className="stat" href={path({ ...params, metric: key })}>
      <div className="bar">
        <Icon />
        {name}
        <ArrowUpRight />
      </div>
      <strong>{count}</strong>
    </a>
  )
  return (
    <>
      <div className="bar projectScope">
        <div>
          <small className="eyeline">Approved scope</small>
          <h2>{scopeName}</h2>
        </div>
        <div className="scopeSelectors">
          <label>
            View by
            <select value={kind} onChange={(event) => go({ ...navigation, scopeKind: event.target.value })}>
              <option>Roadmap</option>
              <option>Milestone</option>
              <option>Sprint</option>
            </select>
          </label>
          <label>
            {kind}
            <select
              value={kind === 'Roadmap' ? r.road || '' : selection}
              onChange={(event) => changeScope(event.target.value)}
              disabled={!road}
            >
              {kind === 'Roadmap' ? (
                <>
                  <option value="">{versions[0] ? 'Active · v' + versions[0].version : 'No published roadmap'}</option>
                  {versions.slice(1).map((entry) => <option key={entry.id} value={entry.id}>Roadmap v{entry.version}</option>)}
                </>
              ) : kind === 'Milestone' ? (
                <>
                  {!allMilestones.length && <option value="">No milestones</option>}
                  {allMilestones.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
                </>
              ) : (
                <>
                  {road?.scope.sprints.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
                  <option value="backlog">Unscheduled backlog</option>
                </>
              )}
            </select>
          </label>
        </div>
      </div>
      {!hasScope && <p className="nothing">Publish a {kind.toLowerCase()} to see its progress here.</p>}
      {hasScope && <>
      <div className="stats">
        {metric('Items', '', items.length, Layers3)}
        {metric('Accepted', 'accepted', totals.done, CheckCircle2)}
        {metric('Blocked', 'blocked', items.filter((x) => x.blocked).length, AlertCircle)}
        {metric('To review', 'review', items.filter((x) => x.review).length, ClipboardCheck)}
      </div>
      <div className="dashGrid">
        <div className="flow">
          <section className="panel planningProgress">
            <div className="bar">
              <h3>Progress</h3>
              <b>{totals.total ? Math.round((totals.done * 100) / totals.total) + '%' : '—'}</b>
            </div>
            <Progress {...totals} />
            {road ? (
              <small>{scopeName} · {totals.done} of {totals.total} accepted</small>
            ) : (
              <p>Start with a proposal to add your first sprint or unscheduled work.</p>
            )}
          </section>
          {kind !== 'Sprint' && milestones.length > 0 && (
            <section className="panel milestoneOverview">
              <div className="bar">
                <h3>Milestones</h3>
                <a className="link" href={path({ project: p.id, road: r.road, level: 'Milestones' })}>
                  View all {milestones.length} →
                </a>
              </div>
              {milestones.slice(0, 3).map((m) => (
                <a
                  key={m.id}
                  className="milestoneOverviewRow"
                  href={path({ project: p.id, road: r.road, level: 'Milestones', milestone: m.id })}
                >
                  <span className="milestoneIcon">
                    <Flag aria-hidden="true" />
                  </span>
                  <span className="milestoneOverviewName">
                    <b>{m.name}</b>
                    <small>
                      {m.sprints.length} {m.sprints.length === 1 ? 'sprint' : 'sprints'} · {m.status}
                    </small>
                  </span>
                  <Progress {...m} />
                  <ArrowUpRight aria-hidden="true" />
                </a>
              ))}
            </section>
          )}
          {kind !== 'Sprint' ? <section className="panel">
            <div className="bar">
              <h3>Sprints</h3>
              <a href={path({ ...params, level: 'Sprints' })} className="link">
                View sprints →
              </a>
            </div>
            {!sprints.length && <p>No sprints in this scope.</p>}
            {sprints.slice((page - 1) * 5, page * 5)
              .map((x) => (
                <a key={x.id} className="line" href={path({ ...params, sprint: x.id })}>
                  <b>{x.name}</b>
                  <small>{x.group}</small>
                  <Progress {...x} />
                </a>
              ))}
            <Pages total={sprints.length} page={page} set={jump} size={5} />
            {kind === 'Roadmap' && <a className="line link" href={path({ ...params, sprint: 'backlog' })}>
              Unscheduled backlog →
            </a>}
          </section> : <section className="panel">
            <div className="bar"><h3>Work items</h3><a className="link" href={path(params)}>View items →</a></div>
            {!items.length && <p>No approved items in this scope.</p>}
            {items.slice(0, 5).map((item) => <a className="line" key={item.id} href={path({ ...params, mode: 'detail', id: item.id })}>
              <b>{item.name}</b><small>{item.status}</small>
            </a>)}
          </section>}
          <section className="panel">
            <div className="bar">
              <h3>Blockers & evidence</h3>
              <a className="link" href={path({ ...params, metric: 'proof' })}>
                With evidence →
              </a>
            </div>
            {!items.some((x) => x.blocked || x.proofs) && (
              <small>No blockers or evidence in this scope.</small>
            )}
            {items
              .filter((x) => x.blocked || x.proofs)
              .sort((a, b) => b.blocked - a.blocked)
              .slice(0, 5)
              .map((x) => (
                <a key={x.id} className="line" href={path({ ...params, mode: 'detail', id: x.id })}>
                  <b>{x.name}</b>
                  <small>{x.state?.blocker || x.state?.proof}</small>
                </a>
              ))}
          </section>
        </div>
        <div className="flow">
          {kind === 'Roadmap' ? <>
          <section className="panel">
            <h3>Project brief</h3>
            <p>{p.summary || 'No purpose added.'}</p>
            {plans.map((x) => (
              <button className="link" key={x.id} onClick={() => open('planView', x.id)}>
                <FileText />
                {x.fields.Title} · v{x.version}
              </button>
            ))}
            <Brief project={p} sources={sources} />
            {p.links.map((x, i) => (
              <a key={i} className="link" href={x.url} target="_blank" rel="noreferrer">
                <ArrowUpRight />
                {x.kind} · {new URL(x.url).hostname}
              </a>
            ))}
          </section>
          <section className="panel">
            <h3>Decision log</h3>
            {!decisions.length && <small>No decisions yet.</small>}
            {decisions.slice(0, 5).map((x) => (
              <button key={x.id} className="line" onClick={() => open('review', x.proposal)}>
                <b>{x.result}</b>
                <small>
                  {x.actor} · {stamp(x.created)}
                </small>
                {x.reason}
              </button>
            ))}
            {decisions.length > 5 && (
              <a className="link" href={path({ tab: 'Proposals' })}>
                All proposals →
              </a>
            )}
          </section>
          </> : <section className="panel scopeDetails">
            <h3>{kind === 'Sprint' && !backlog ? 'Sprint goal' : kind === 'Milestone' ? 'Milestone details' : 'Unscheduled work'}</h3>
            {sprint && <p>{sprint.goal}</p>}
            {sprint && parent && <a className="link" href={path({ ...navigation, scopeKind: 'Milestone', milestone: parent.id })}>{parent.name} →</a>}
            {milestone && <p>{sprints.length} {sprints.length === 1 ? 'sprint' : 'sprints'}{milestone.date && ' · Due ' + milestone.date}</p>}
            {backlog && <p>Approved items without a sprint assignment.</p>}
          </section>}
        </div>
      </div>
      </>}
    </>
  )
}
