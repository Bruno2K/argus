import { randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { z } from 'zod'
import { check, Scope, uuid, Input, string } from '../library'
import {
  portfolio,
  blueprint,
  createProject,
  parse,
  unique,
  guard,
  key,
  keys,
  short,
  required,
  dataset,
} from './portfolio'
import {
  ScopeData,
  State,
  Roadmap,
  Activity,
  Project,
  empty,
  workflow,
  initial,
  transitions,
  accepted,
  stateAt,
  Item,
} from './model'
const date = z.union([z.literal(''), z.iso.date().refine((d) => d >= '1000-01-01')])
const lines = z.array(required).max(100)
export const scopeSchema = z.strictObject({
  plans: keys,
  milestones: z.array(z.strictObject({ id: key, name: short, date })).max(300),
  sprints: z
    .array(
      z.strictObject({
        id: key,
        name: short,
        start: date,
        end: date,
        goal: required,
        spec: required,
        requirements: lines.min(1),
        milestone: z.union([key, z.literal('')]),
        specId: key.optional(),
      })
    )
    .max(500),
  items: z
    .array(
      z.strictObject({
        id: key,
        name: short,
        spec: required,
        criteria: lines.min(1),
        tasks: lines,
        labels: z.array(short).max(24),
        due: date,
        sprint: z.union([key, z.literal('')]),
        dependencies: keys,
        specId: key.optional(),
      })
    )
    .max(3000),
})
function material(i: Item) {
  return [i.name, i.spec, i.criteria, i.dependencies.slice().sort(), i.tasks]
}
function validate(input: unknown, prior: ScopeData) {
  const scope = parse(scopeSchema, input)
  const all = [...scope.items, ...scope.sprints, ...scope.milestones]
  check(unique(all.map((i) => i.id)), 'Each item must appear once in one sprint or the backlog.')
  for (const sp of scope.sprints) {
    check(
      (!sp.start && !sp.end) || (sp.start && sp.end && sp.end >= sp.start),
      'Set both sprint dates in order or leave both empty.'
    )
    check(!sp.milestone || scope.milestones.some((m) => m.id === sp.milestone), 'Milestone unavailable')
    const before = prior.sprints.find((x) => x.id === sp.id)
    const content = (x: typeof sp) => [x.name, x.goal, x.spec, x.requirements]
    sp.specId = before && isDeepStrictEqual(content(before), content(sp)) ? before.specId : randomUUID()
  }
  const items = new Map(scope.items.map((i) => [i.id, i]))
  const visited = new Set<string>(),
    active = new Set<string>()
  function visit(id: string) {
    if (visited.has(id)) return
    const item = items.get(id)
    check(item, 'Dependencies must belong to this roadmap.')
    check(!active.has(id), 'Dependency cycle detected.')
    active.add(id)
    for (const next of item.dependencies) visit(next)
    active.delete(id)
    visited.add(id)
  }
  for (const i of scope.items) {
    check(!i.sprint || scope.sprints.some((x) => x.id === i.sprint), 'Unknown sprint')
    check(!i.dependencies.includes(i.id), 'An item cannot depend on itself.')
    visit(i.id)
    const before = prior.items.find((x) => x.id === i.id)
    i.specId = before && isDeepStrictEqual(material(i), material(before)) ? before.specId : randomUUID()
  }
  return scope
}
async function current(s: Scope, project: string | null): Promise<Roadmap | undefined> {
  if (!project) return undefined
  await s.one('select id from projects where workspace=$1 and id=$2', uuid(project))
  return (
    await s.rows(
      'select * from roadmaps where workspace=$1 and project=$2 order by version desc limit 1',
      project
    )
  )[0] as Roadmap | undefined
}
async function checkScope(s: Scope, scope: ScopeData, project: string | null, base?: Roadmap) {
  const plans = await s.rows(
    'select plan from plan_editions where workspace=$1 and id=any($2::uuid[])',
    scope.plans
  )
  check(
    plans.length === scope.plans.length && unique(plans.map((p) => p.plan)),
    'Choose one edition of each permitted plan.'
  )
  const claimed = new Map<string, string>()
  for (const k of ['items', 'sprints', 'milestones'] as const)
    for (const x of scope[k]) claimed.set(x.id, k)
  // A previously approved key may only continue the same entity on its current branch.
  for (const r of await s.rows('select project,scope from roadmaps where workspace=$1')) {
    for (const k of ['items', 'sprints', 'milestones'] as const)
      for (const x of r.scope[k]) {
        if (claimed.has(x.id))
          check(
            project === r.project &&
              claimed.get(x.id) === k &&
              base?.scope[k].some((y) => y.id === x.id),
            'This ID already belongs to other or retired work.'
          )
      }
  }
}
async function propose(s: Scope, b: Input) {
  const project = b.project ? uuid(b.project) : null
  const existing = await current(s, project)
  guard(
    (b.base ?? null) === (existing?.id ?? null),
    'The approved roadmap changed. Reopen the latest version.'
  )
  const draft = b.draft ? uuid(b.draft) : randomUUID()
  const prior = (
    await s.rows(
      'select * from proposals where workspace=$1 and draft=$2 order by edition desc limit 1',
      draft
    )
  )[0]
  guard((prior?.id ?? null) === (b.previous ?? null))
  if (prior) {
    check(prior.project === project, 'Cannot redirect a saved proposal')
    const decision = (
      await s.rows('select result from decisions where workspace=$1 and proposal=$2', prior.id)
    )[0]
    check(decision?.result !== 'Approved', 'Create a new change for approved scope.')
  }
  const template = project ? null : await blueprint(s, b.blueprint)
  const scope = validate(b.scope, existing?.scope ?? empty())
  await checkScope(s, scope, project, existing)
  check(!existing || !isDeepStrictEqual(scope, existing.scope), 'No scope changes to review.')
  return s.one(
    `insert into proposals(workspace,draft,edition,project,blueprint,base,scope,reason,actor)
 values($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id,draft,edition`,
    draft,
    (prior?.edition || 0) + 1,
    project,
    template,
    existing?.id ?? null,
    scope,
    string(b.reason, 1000),
    s.actor.name
  )
}
async function append(
  s: Scope,
  road: Roadmap,
  item: Item,
  seq: number,
  state: State,
  action: string,
  note: string
) {
  return s.one(
    `insert into work_events(workspace,project,roadmap,version,item,spec,seq,state,action,note,actor)
 values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) returning *`,
    road.project,
    road.id,
    road.version,
    item.id,
    item.specId,
    seq + 1,
    state,
    action,
    note,
    s.actor.name
  )
}
async function eventMap(s: Scope, road: Roadmap) {
  return stateAt(
    await s.rows(
      'select distinct on(item) * from work_events where workspace=$1 and project=$2 order by item,seq desc',
      road.project
    ),
    road
  )
}
async function reconcile(s: Scope, road: Roadmap, p: Project) {
  const last = await eventMap(s, road)
  const changed = new Set<string>()
  const flow = workflow(p.domain)
  // Completed dependents also need review if a previously satisfied prerequisite is reopened.
  let repeat = true
  while (repeat) {
    repeat = false
    for (const item of road.scope.items) {
      const e = last.get(item.id)
      if (!e || !accepted(e.state) || changed.has(item.id)) continue
      if (
        e.spec !== item.specId ||
        item.dependencies.some(
          (id) => changed.has(id) || !accepted(last.get(id)?.state ?? initial(p.domain))
        )
      ) {
        changed.add(item.id)
        repeat = true
        await append(
          s,
          road,
          item,
          e.seq,
          { ...e.state, proof: '', review: true, status: flow.at(-2)! },
          'Review required',
          e.spec !== item.specId ? 'Specification changed' : 'Dependency reopened'
        )
      }
    }
  }
}
async function decide(s: Scope, b: Input, approve: boolean) {
  const proposal = await s.one('select * from proposals where workspace=$1 and id=$2', uuid(b.proposal))
  const prev = (
    await s.rows('select * from decisions where workspace=$1 and proposal=$2', proposal.id)
  )[0]
  if (prev) {
    guard(prev.result === (approve ? 'Approved' : 'Rejected'), 'This proposal already has a decision.')
    return approve
      ? s.one('select id,project,version from roadmaps where workspace=$1 and proposal=$2', proposal.id)
      : { id: prev.id }
  }
  guard(
    !(
      await s.rows(
        'select 1 from proposals where workspace=$1 and draft=$2 and edition>$3',
        proposal.draft,
        proposal.edition
      )
    ).length,
    'Review the latest proposal edition.'
  )
  const reason = string(b.reason, 1000)
  const decision = await s.one(
    'insert into decisions(workspace,proposal,result,actor,reason) values($1,$2,$3,$4,$5) returning id',
    proposal.id,
    approve ? 'Approved' : 'Rejected',
    s.actor.name,
    reason
  )
  if (!approve) return decision
  const prior = await current(s, proposal.project)
  guard(
    (prior?.id ?? null) === proposal.base,
    'A different proposal won. This proposal is still pending. Compare against the latest roadmap.'
  )
  await checkScope(s, proposal.scope, proposal.project, prior)
  const id = proposal.project ?? (await createProject(s, await blueprint(s, proposal.blueprint))).id
  const road = (await s.one(
    `insert into roadmaps(workspace,project,version,proposal,predecessor,scope,actor,reason)
 values($1,$2,$3,$4,$5,$6,$7,$8) returning *`,
    id,
    (prior?.version ?? 0) + 1,
    proposal.id,
    proposal.base,
    proposal.scope,
    s.actor.name,
    reason
  )) as Roadmap
  await reconcile(
    s,
    road,
    (await s.one('select * from projects where workspace=$1 and id=$2', id)) as Project
  )
  return { id: road.id, project: id, version: road.version }
}
async function progress(s: Scope, b: Input) {
  const p = (await s.one(
    'select * from projects where workspace=$1 and id=$2',
    uuid(b.project)
  )) as Project
  const road = await current(s, p.id)
  check(road, 'Publish a roadmap first')
  guard(road.id === b.road, 'A newer roadmap is active. Reopen the item.')
  const item = road.scope.items.find((x) => x.id === b.item)
  check(item, 'Work item unavailable.')
  const map = await eventMap(s, road),
    e = map.get(item.id)
  const seq = e?.seq ?? 0
  guard(b.seq === seq, 'This item changed in another session. The board has been refreshed.')
  const state = { ...(e?.state ?? initial(p.domain)) }
  const note = b.note ? string(b.note, 4000) : ''
  const action = string(b.action)
  if (action === 'Status') {
    check(
      transitions(p.domain, state.status).includes(b.status),
      'Choose the next stage or return one stage for corrections.'
    )
    if (b.status === workflow(p.domain).at(-1)) {
      check(!state.blocker, 'Clear the blocker before accepting.')
      check(
        item.dependencies.every((id) => accepted(map.get(id)?.state ?? initial(p.domain))),
        'Finish blocking dependencies first.'
      )
      check(b.confirmed === true && note, 'Confirm the current criteria and record supporting evidence.')
      state.review = false
      state.proof = note
    } else if (accepted(state)) state.proof = ''
    state.status = b.status
  } else if (action === 'Block') {
    check(note && !state.blocker && !accepted(state), 'Reopen accepted work first and enter a blocker.')
    state.blocker = note
  } else if (action === 'Unblock') {
    check(state.blocker && note, 'Record the resolution.')
    state.blocker = ''
  } else if (action === 'Forecast') {
    state.forecast = parse(date, b.date)
  } else if (action === 'Evidence' || action === 'Comment') {
    check(note, 'Enter a note.')
    if (action === 'Evidence') state.proof = note
  } else check(false, 'Unknown activity')
  const result = await append(s, road, item, seq, state, action, note)
  if (action === 'Status') await reconcile(s, road, p)
  return result
}
export async function command(s: Scope, op: string, b: Input) {
  if (op === 'propose') return propose(s, b)
  if (op === 'approve' || op === 'reject') return decide(s, b, op === 'approve')
  if (op === 'activity') return progress(s, b)
  return portfolio(s, op, b)
}
export async function snapshot(s: Scope, roadId: string) {
  const road = (await s.one(
    'select * from roadmaps where workspace=$1 and id=$2',
    uuid(roadId)
  )) as Roadmap
  const data = await dataset(s)
  const project = data.projects.find((p) => p.id === road.project)!
  const plans = data.plans.filter((p) => road.scope.plans.includes(p.id))
  const ideas = data.ideas
    .filter((i) => plans.some((p) => p.ideas.includes(i.id)))
    .map((i) => ({
      ...i,
      pins: i.pins.map(({ document, anchor, version }) => ({ document, anchor, version })),
    }))
  return { format: 'argus-planning/1', project, roadmap: road, plans, ideas }
}
