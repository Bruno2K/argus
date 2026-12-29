import { ArrowUpRight, CalendarDays, ChevronDown, Flag, Pencil, Plus } from 'lucide-react'
import {
  Button,
  accepted,
  day,
  initial,
  path,
  rows,
  stateAt,
  useNav,
  useP,
  workflow,
  type Dataset,
  type Project,
  type Roadmap,
} from './shared'
import { Progress } from './Views'

export function milestoneGroups(d: Dataset, p: Project, road: Roadmap) {
  const sprintRows = new Map(
    rows(d, { project: p.id, road: road.id, level: 'Sprints' }).map((s) => [s.id, s])
  )
  const state = stateAt(d.events, road)
  const stages = workflow(p.domain)
  const reviewStages = stages.slice(p.domain === 'Software' ? 3 : 2, -1)
  return road.scope.milestones.map((m) => {
    const sprints = road.scope.sprints
      .filter((s) => s.milestone === m.id)
      .map((s) => sprintRows.get(s.id)!)
    const assigned = new Set(sprints.map((s) => s.id))
    const work = road.scope.items
      .filter((i) => assigned.has(i.sprint))
      .map((i) => state.get(i.id)?.state ?? initial(p.domain))
    const done = work.filter(accepted).length
    const open = work.filter((x) => !accepted(x))
    const blocked = open.filter((x) => x.blocker).length
    const review = open.filter((x) => x.review || reviewStages.includes(x.status)).length
    const status = !work.length
      ? 'No approved items'
      : !open.length
        ? 'Complete'
        : blocked
          ? 'Blocked'
          : review === open.length
            ? 'In review'
            : done || open.some((x) => x.status !== stages[0] || x.review)
              ? 'Under way'
              : 'Planned'
    return { ...m, sprints, total: work.length, done, blocked, review, status }
  })
}

export function Milestones({
  project,
  road,
  active,
}: {
  project: Project
  road?: Roadmap
  active: boolean
}) {
  const { d, r } = useP()
  const { open } = useNav()
  const groups = road ? milestoneGroups(d, project, road) : []
  const unassigned = road?.scope.sprints.filter((s) => !s.milestone) ?? []
  const sprintLink = (sprint: string) =>
    path({ project: project.id, road: r.road, level: 'Items', sprint })
  const manage = (editKey: string) => open('builder', '', { kind: 'milestones', editKey })
  return (
    <section className="milestoneView" aria-labelledby="milestones-heading">
      <div className="bar milestoneHead">
        <div>
          <h2 id="milestones-heading">Milestones</h2>
          <p>{groups.length} milestones · {road?.scope.sprints.length ?? 0} sprints</p>
        </div>
        {active && (
          <Button variant="outline" onClick={() => manage('new')}>
            <Plus /> Add milestone
          </Button>
        )}
      </div>
      {!groups.length && (
        <div className="nothing">
          <Flag aria-hidden="true" />
          <h3>No published milestones</h3>
          <p>Propose a milestone and assign sprints to it in the roadmap editor.</p>
        </div>
      )}
      <div className="milestoneList">
        {groups.map((m) => (
          <article className="milestoneCard" key={m.id}>
            <details open={r.milestone === m.id || undefined}>
              <summary className="milestoneSummary">
                <span className="milestoneIcon"><Flag aria-hidden="true" /></span>
                <span className="milestoneTitle">
                  <strong>{m.name}</strong>
                  <small>
                    {m.sprints.length} {m.sprints.length === 1 ? 'sprint' : 'sprints'}
                    {m.date && <> · <time dateTime={m.date}>{day(m.date)}</time></>}
                  </small>
                </span>
                <span className={'pill ' + (m.status === 'Complete' ? 'ok' : m.blocked ? 'stop' : m.review ? 'attention' : '')}>
                  {m.status}
                </span>
                <ChevronDown className="milestoneChevron" aria-hidden="true" />
                <span className="milestoneTrack">
                  <Progress done={m.done} total={m.total} />
                  {m.total > 0 && (
                    <small>{m.done} accepted{m.review > 0 && ' · ' + m.review + ' in review'}{m.blocked > 0 && ' · ' + m.blocked + ' blocked'}</small>
                  )}
                </span>
              </summary>
              <div className="milestoneBody">
                <div className="bar milestoneBodyHead">
                  <h3>Sprints in this milestone</h3>
                  <div className="actions">
                    <a className="link" href={path({ project: project.id, road: r.road, scopeKind: 'Milestone', milestone: m.id })}>Milestone overview →</a>
                  {active && <>
                      <Button size="sm" variant="ghost" onClick={() => manage(m.id)}>
                        <Pencil /> Propose edit
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => open('builder', '', { kind: 'sprints' })}>
                        Manage sprint assignments
                      </Button>
                  </>}
                  </div>
                </div>
                {m.sprints.length ? (
                  <ul className="milestoneSprints">
                    {m.sprints.map((s) => (
                      <li key={s.id}>
                        <a href={sprintLink(s.id)}>
                          <div>
                            <strong>{s.name}</strong>
                            {s.from && s.date && <small><CalendarDays aria-hidden="true" /> {day(s.from)} – {day(s.date)}</small>}
                          </div>
                          <span className="pill">{s.status}</span>
                          <Progress done={s.done} total={s.total} />
                          <ArrowUpRight aria-hidden="true" />
                        </a>
                      </li>
                    ))}
                  </ul>
                ) : <p>No sprints assigned.</p>}
              </div>
            </details>
          </article>
        ))}
      </div>
      {unassigned.length > 0 && (
        <details className="panel unassignedSprints">
          <summary>Sprints without a milestone <span className="pill">{unassigned.length}</span></summary>
          <ul className="milestoneSprints">
            {unassigned.map((s) => <li key={s.id}><a href={sprintLink(s.id)}><strong>{s.name}</strong><ArrowUpRight aria-hidden="true" /></a></li>)}
          </ul>
        </details>
      )}
    </section>
  )
}

