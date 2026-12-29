import { Scope } from './library'
import {
  accepted,
  initial,
  rows,
  stateAt,
  type HomeData,
  type Roadmap,
  type Activity,
} from './planning/model'

// Keep text, media, drafts, proposal bodies and event notes off the home response.
export async function home(s: Scope): Promise<HomeData> {
  const counts: HomeData['counts'] = await s.one(`select count(*)::int as documents,
    count(*) filter (where not exists (select 1 from memberships m
      where m.workspace=d.workspace and m.document=d.id))::int as inbox,
    (select count(*)::int from projects where workspace=$1) as projects
    from documents d where d.workspace=$1 and not archived`)
  const recent = await s.rows(`select d.id,d.title,d.kind,d.head,r.created,
    (select coalesce(pt.name,a.name) from memberships m
      join nodes t on t.id=m.thread and t.workspace=m.workspace
      join nodes n on n.id=t.parent and n.workspace=t.workspace
      join nodes a on a.id=n.parent and a.workspace=n.workspace
      left join project_topics f on f.workspace=n.workspace and f.topic=n.id
      left join current_projects pt on pt.id=f.id and pt.workspace=f.workspace
      where m.workspace=d.workspace and m.document=d.id and not a.archived
      order by pt.id nulls last,a.position,t.id limit 1) as folder
    from documents d join revisions r on r.workspace=d.workspace and r.document=d.id and r.version=d.head
    where d.workspace=$1 and not d.archived order by r.created desc,d.id limit 6`)
  const projects = await s.rows(`select p.id,p.name,p.domain,pt.topic,
    greatest(p.created,(select max(created) from work_events where workspace=$1 and project=p.id),
      (select max(created) from roadmaps where workspace=$1 and project=p.id)) as updated
    from current_projects p join project_topics pt on pt.workspace=p.workspace and pt.id=p.id
    where p.workspace=$1 order by updated desc,p.id limit 4`)
  const ids = projects.map((p) => p.id)
  const roadmaps = await s.rows(
    `select distinct on(project) id,project,version,scope from roadmaps
    where workspace=$1 and project=any($2::uuid[]) order by project,version desc`,
    ids
  )
  const events = await s.rows(
    `select distinct on(project,item) project,item,version,seq,state
    from work_events where workspace=$1 and project=any($2::uuid[]) order by project,item,seq desc`,
    ids
  )
  const progress = rows({ projects, roadmaps, events }, { level: 'Projects' })
  const research = await s.rows(`select report,seq,title,approved,pending,created from (
    select distinct on(report) report,seq,coalesce(data#>>'{narrative,title}',data->>'question') title,
    data ? 'approved' approved,data ? 'pending' pending,created
    from research_log where workspace=$1 order by report,seq desc) latest
    order by created desc,report limit 3`)
  return {
    research,
    counts,
    recent,
    projects: projects.map(({ id, name, domain, topic, updated }) => {
      const { total, done, blocked, review } = progress.find((x) => x.project === id)!
      const road = (roadmaps as Roadmap[]).find((r) => r.project === id)
      const states = road && stateAt(events as Activity[], road)
      const ready =
        road?.scope.items.filter((item) => {
          const state = states?.get(item.id)?.state ?? initial(domain)
          return (
            !accepted(state) &&
            !state.blocker &&
            item.dependencies.every((dep) => accepted(states?.get(dep)?.state ?? initial(domain)))
          )
        }) ?? []
      const active =
        ready.find((i) => {
          const status = states?.get(i.id)?.state.status
          return status && status !== initial(domain).status
        }) ?? ready[0]
      const next =
        active && road
          ? {
              id: active.id,
              name: active.name,
              road: road.id,
              status: states?.get(active.id)?.state.status ?? initial(domain).status,
            }
          : null
      return { id, name, domain, topic, updated, total, done, blocked, review, next }
    }),
  }
}
