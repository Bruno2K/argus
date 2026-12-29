// Pure shared contracts and read model. The API and all presentation modes use these rules.
export const domains = [
  'Software',
  'Reading',
  'Certification',
  'Research',
  'Finance',
  'Business',
  'Content',
  'General',
] as const
export type Domain = (typeof domains)[number]
export function workflow(domain: Domain) {
  if (domain === 'Software')
    return ['Backlog', 'Ready', 'In Progress', 'Code Review', 'QA', 'UAT', 'Done']
  if (domain === 'Research') return ['Planned', 'Researching', 'Reviewing', 'Completed']
  return ['Planned', 'In Progress', 'Review', 'Done']
}
export type Pin = { document: string; version: number; anchor: string; excerpt?: string; title?: string }
export type Idea = { id: string; title: string; note: string; pins: Pin[]; created: string }
export const fields = [
  'Title',
  'Goal',
  'Scope',
  'Exclusions',
  'Requirements',
  'Risks',
  'Alternatives',
  'Dependencies',
  'Success measures',
] as const
export type PlanFields = Record<(typeof fields)[number], string>
export type Plan = {
  id: string
  plan: string
  version: number
  ideas: string[]
  fields: PlanFields
  actor: string
  created: string
}
export type Blueprint = {
  name: string
  domain: Domain
  summary: string
  docs: string[]
  links: { kind: 'Repository' | 'Infrastructure' | 'Reference'; url: string }[]
}
export type Project = Blueprint & { id: string; created: string }
export type Milestone = { id: string; name: string; date: string }
export type Sprint = {
  id: string
  name: string
  start: string
  end: string
  goal: string
  spec: string
  requirements: string[]
  milestone: string
  specId?: string
}
export type Item = {
  id: string
  name: string
  sprint: string
  spec: string
  criteria: string[]
  tasks: string[]
  dependencies: string[]
  labels: string[]
  due: string
  specId?: string
}
export type ScopeData = { plans: string[]; milestones: Milestone[]; sprints: Sprint[]; items: Item[] }
export const empty = (): ScopeData => ({ plans: [], milestones: [], sprints: [], items: [] })
export type Proposal = {
  id: string
  project: string | null
  blueprint: Blueprint | null
  base: string | null
  draft: string
  edition: number
  reason: string
  scope: ScopeData
  actor: string
  created: string
}
export type Decision = {
  id: string
  proposal: string
  result: 'Approved' | 'Rejected'
  actor: string
  reason: string
  created: string
}
export type Roadmap = {
  id: string
  project: string
  version: number
  predecessor: string | null
  proposal: string
  actor: string
  reason: string
  scope: ScopeData
  created: string
}
export type State = { status: string; blocker: string; proof: string; review: boolean; forecast: string }
export type Activity = {
  id: string
  project: string
  roadmap: string
  item: string
  spec: string
  version: number
  seq: number
  actor: string
  action: string
  note: string
  state: State
  created: string
}
export type ProjectFolder = {
  project: string
  topic: string
  threads: { id: string; name: string; docs: string[] }[]
}
export type HomeData = {
  research: {
    report: string
    seq: number
    title: string
    approved: boolean
    pending: boolean
    created: string
  }[]
  counts: { documents: number; inbox: number; projects: number }
  recent: {
    id: string
    title: string
    kind: string
    head: number
    created: string
    folder: string | null
  }[]
  projects: {
    id: string
    name: string
    domain: string
    topic: string
    updated: string
    total: number
    done: number
    blocked: number
    review: number
    next: { id: string; name: string; road: string; status: string } | null
  }[]
}
export type Dataset = {
  folders: ProjectFolder[]
  projects: Project[]
  ideas: Idea[]
  plans: Plan[]
  proposals: Proposal[]
  decisions: Decision[]
  roadmaps: Roadmap[]
  events: Activity[]
  docs: { id: string; title: string; head: number }[]
}
export const initial = (domain: Domain): State => ({
  status: workflow(domain)[0],
  blocker: '',
  proof: '',
  review: false,
  forecast: '',
})
export function transitions(domain: Domain, status: string) {
  const flow = workflow(domain),
    i = flow.indexOf(status)
  return i < 0 ? [] : [flow[i + 1], flow[i - 1]].filter(Boolean)
}
export function stateAt(events: Activity[], road: Roadmap) {
  const map = new Map<string, Activity>()
  for (const e of events)
    if (e.project === road.project && e.version <= road.version && e.seq > (map.get(e.item)?.seq ?? 0))
      map.set(e.item, e)
  return map
}
export const accepted = (state: State) =>
  ['Done', 'Completed'].includes(state.status) && !!state.proof && !state.review && !state.blocker
export function head(data: Dataset, project: string) {
  return data.roadmaps.find((r) => r.project === project)
}
export function latest<T>(all: T[], key: (x: T) => string) {
  const seen = new Set<string>()
  return all.filter((x) => {
    const id = key(x)
    if (seen.has(id)) return false
    seen.add(id)
    return true
  })
}
export type Row = {
  id: string
  name: string
  level: string
  project: string
  road: string
  version: number
  status: string
  from: string
  date: string
  labels: string[]
  total: number
  done: number
  blocked: number
  review: number
  proofs: number
  group: string
  item?: Item
  state?: State
  seq?: number
}
export const levelNames = ['Projects', 'Roadmaps', 'Sprints', 'Items']
export type Filters = Record<string, string>
export function rows(data: Pick<Dataset, 'projects' | 'roadmaps' | 'events'>, f: Filters): Row[] {
  const result: Row[] = []
  const level = f.level || 'Items'
  for (const project of data.projects) {
    if (f.project && f.project !== project.id) continue
    const roads = data.roadmaps.filter((x) => x.project === project.id)
    const selected = f.road
      ? roads.filter((x) => x.id === f.road)
      : level === 'Roadmaps'
        ? roads
        : roads.slice(0, 1)
    for (const road of selected) {
      const scope = road.scope
      const map = stateAt(data.events, road)
      const states = scope.items.map((item) => ({
        item,
        state: map.get(item.id)?.state ?? initial(project.domain),
        seq: map.get(item.id)?.seq ?? 0,
      }))
      const add = (
        id: string,
        name: string,
        status: string,
        from: string,
        date: string,
        group: string,
        subset: typeof states,
        details?: (typeof states)[number]
      ) => {
        const labels = [...new Set(subset.flatMap((x) => x.item.labels))]
        const row = {
          id,
          name,
          status,
          from,
          date,
          group,
          labels,
          level,
          project: project.id,
          road: road.id,
          version: road.version,
          total: subset.length,
          done: subset.filter((x) => accepted(x.state)).length,
          blocked: subset.filter((x) => x.state.blocker).length,
          review: subset.filter((x) => x.state.review).length,
          proofs: subset.filter((x) => x.state.proof).length,
          ...details,
        }
        if (f.q && ![name, group, id, ...labels].join(' ').toLowerCase().includes(f.q.toLowerCase()))
          return
        if ((f.label && !labels.includes(f.label)) || (f.status && status !== f.status)) return
        if (
          (f.metric === 'blocked' && !row.blocked) ||
          (f.metric === 'accepted' && !row.done) ||
          (f.metric === 'review' && !row.review) ||
          (f.metric === 'proof' && !row.proofs) ||
          (f.metric === 'undated' && date)
        )
          return
        result.push(row)
      }
      const scoped = states.filter((x) => !f.sprint || (x.item.sprint || 'backlog') === f.sprint)
      const period = (key: 'start' | 'end') =>
        scope.sprints
          .map((s) => s[key])
          .filter(Boolean)
          .sort()
          .at(key === 'start' ? 0 : -1) || ''
      if (level === 'Projects')
        add(
          project.id,
          project.name,
          project.domain,
          period('start'),
          period('end'),
          project.summary,
          scoped
        )
      if (level === 'Roadmaps')
        add(
          road.id,
          'Roadmap v' + road.version,
          road.id === roads[0]?.id ? 'Active' : 'Previous',
          period('start'),
          period('end'),
          road.reason,
          scoped
        )
      if (level === 'Sprints')
        for (const sp of scope.sprints) {
          if (f.sprint && f.sprint !== sp.id) continue
          const subset = scoped.filter((x) => x.item.sprint === sp.id)
          add(
            sp.id,
            sp.name,
            !subset.length
              ? 'Empty'
              : subset.every((x) => accepted(x.state))
                ? 'Complete'
                : subset.some((x) => x.seq)
                  ? 'Under way'
                  : 'Planned',
            sp.start,
            sp.end,
            sp.goal,
            subset
          )
        }
      if (level === 'Items')
        for (const x of scoped)
          add(
            x.item.id,
            x.item.name,
            x.state.status,
            '',
            x.item.due,
            scope.sprints.find((y) => y.id === x.item.sprint)?.name || 'Backlog',
            [x],
            x
          )
    }
    if (
      !roads.length &&
      level === 'Projects' &&
      !f.road &&
      (!f.metric || f.metric === 'undated') &&
      !f.label &&
      (!f.status || f.status === project.domain) &&
      (!f.q ||
        [project.name, project.summary, project.id].join(' ').toLowerCase().includes(f.q.toLowerCase()))
    )
      result.push({
        level,
        id: project.id,
        name: project.name,
        project: project.id,
        road: '',
        version: 0,
        status: project.domain,
        group: project.summary,
        date: '',
        from: '',
        labels: [],
        total: 0,
        done: 0,
        blocked: 0,
        proofs: 0,
        review: 0,
      })
  }
  return result
}
