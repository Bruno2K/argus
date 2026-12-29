import { useState } from 'react'
import { isEqual } from './diff'
import { ProjectFields, blankProject } from './Portfolio'
import {
  useP,
  useNav,
  Button,
  Checks,
  Field,
  Pick,
  Window,
  Pages,
  split,
  key,
  short,
  go,
  head,
  latest,
  status,
  empty,
  stamp,
  type ScopeData,
  type Item,
  type Sprint,
  type Milestone,
  type Dataset,
  type Blueprint,
} from './shared'

type Kind = 'items' | 'sprints' | 'milestones'
const names = { items: 'item', sprints: 'sprint', milestones: 'milestone' }
const groups = ['milestones', 'sprints', 'items'] as const
type Entity = Item | Sprint | Milestone
function newEntity(k: Kind): Entity {
  const common = { id: key(), name: '' }
  if (k === 'milestones') return { ...common, date: '' }
  if (k === 'sprints')
    return { ...common, start: '', end: '', goal: '', spec: '', requirements: [], milestone: '' }
  return {
    ...common,
    spec: '',
    sprint: '',
    due: '',
    criteria: [],
    labels: [],
    dependencies: [],
    tasks: [],
  }
}
function EntityForm({
  entity,
  scope,
  apply,
  cancel,
}: {
  entity: Entity
  scope: ScopeData
  apply: (v: Entity) => void
  cancel: () => void
}) {
  const [x, change] = useState<any>(entity)
  const set = (k: string, v: any) => change({ ...x, [k]: v })
  const field = (k: string, label: string, long = false, required = false, type = 'text') => (
    <Field
      label={label}
      value={x[k] || ''}
      set={(v) => set(k, v)}
      long={long}
      required={required}
      type={type}
    />
  )
  function lines(k: string, label: string, required = false) {
    return (
      <label className="field">
        {label}
        <textarea
          rows={3}
          required={required}
          placeholder="One per line"
          defaultValue={x[k].join('\n')}
          onChange={(ev) => set(k, split(ev.target.value))}
        />
      </label>
    )
  }
  return (
    <form
      onSubmit={(ev) => {
        ev.preventDefault()
        apply(x)
      }}
    >
      <div className="bar">
        <h3>{'criteria' in x ? 'Work item' : 'goal' in x ? 'Sprint' : 'Milestone'}</h3>
        <small>{short(x.id)}</small>
      </div>
      {field('name', 'Name', false, true)}
      {'criteria' in x ? (
        <>
          <div className="pair">
            <Pick
              label="Sprint"
              value={x.sprint}
              set={(v) => set('sprint', v)}
              placeholder="Unscheduled backlog"
              options={scope.sprints.map((s) => [s.id, s.name])}
            />
            {field('due', 'Committed due date', false, false, 'date')}
          </div>
          {field('spec', 'Specification', true, true)}
          <div className="pair">
            {lines('criteria', 'Acceptance criteria', true)}
            {lines('tasks', 'Optional tasks')}
          </div>
          <label className="field">
            Labels
            <input
              defaultValue={x.labels.join(', ')}
              placeholder="Comma separated"
              onChange={(ev) => set('labels', split(ev.target.value.replaceAll(',', '\n')))}
            />
          </label>
          <Checks
            label="Blocking dependencies"
            values={x.dependencies}
            set={(v) => set('dependencies', v)}
            options={scope.items.filter((i) => i.id !== x.id).map((i) => [i.id, i.name])}
          />
        </>
      ) : 'goal' in x ? (
        <>
          {field('goal', 'Sprint goal', false, true)}
          <div className="pair">
            {field('start', 'Start date', false, false, 'date')}
            {field('end', 'End date', false, false, 'date')}
          </div>
          <Pick
            label="Milestone"
            options={scope.milestones.map((m) => [m.id, m.name])}
            placeholder="No milestone"
            value={x.milestone}
            set={(v) => set('milestone', v)}
          />
          <div className="pair">
            {field('spec', 'Sprint specification', true, true)}
            {lines('requirements', 'Requirements', true)}
          </div>
        </>
      ) : (
        field('date', 'Milestone date', false, false, 'date')
      )}
      <div className="actions">
        <Button>Apply to draft</Button>
        <Button variant="ghost" type="button" onClick={cancel}>
          Cancel edit
        </Button>
      </div>
    </form>
  )
}
export function Builder() {
  const { d, r, save, busy, fail } = useP()
  const prior = d.proposals.find((x) => x.id === r.id)
  const [target, choose] = useState(prior?.project ?? r.project ?? '')
  const active = head(d, target)
  const [base, setBase] = useState(active?.id ?? null)
  const [template, design] = useState<Blueprint>(
    prior?.blueprint ?? {
      ...blankProject(),
      name: d.plans.find((p) => p.id === r.planId)?.fields.Title || '',
    }
  )
  const mergePlan = (scope: ScopeData) => {
    const plan = d.plans.find((p) => p.id === r.planId)
    if (!plan) return scope
    return {
      ...scope,
      plans: [
        ...scope.plans.filter((id) => d.plans.find((p) => p.id === id)?.plan !== plan.plan),
        plan.id,
      ],
    }
  }
  const [scope, set] = useState<ScopeData>(() => mergePlan(prior?.scope ?? active?.scope ?? empty()))
  const [reason, why] = useState(prior?.reason ?? '')
  const [kind, switchTo] = useState<Kind>(
    (r.kind as Kind) && groups.includes(r.kind as Kind) ? (r.kind as Kind) : 'items'
  )
  const [entity, edit] = useState<Entity | undefined>(() =>
    kind === 'milestones' && r.editKey === 'new'
      ? newEntity('milestones')
      : scope[kind].find((i) => i.id === r.editKey)
  )
  const [page, jump] = useState(1)
  const [dirty, touch] = useState(false)
  function change(newValue: ScopeData) {
    touch(true)
    set(newValue)
    edit(undefined)
    fail('')
  }
  function submit() {
    if (!reason.trim() || (!target && !template.name.trim()))
      return fail('Enter a project name and a reason for review.')
    save(
      'propose',
      {
        project: target || null,
        base,
        blueprint: target ? undefined : template,
        reason,
        scope,
        draft: prior?.draft,
        previous: prior?.id,
      },
      (x) => go({ tab: 'Proposals', mode: 'review', id: x.id })
    )
  }
  const options = latest(d.plans, (x) => x.plan).map(
    (p) => [p.id, p.fields.Title + ' · v' + p.version] as [string, string]
  )
  for (const id of scope.plans)
    if (!options.some((x) => x[0] === id)) {
      const p = d.plans.find((p) => p.id === id)
      if (p) options.push([id, p.fields.Title + ' · v' + p.version])
    }
  const stale = prior && prior.base !== base
  const superseded = (active?.id ?? null) !== base
  return (
    <Window
      wide
      title={entity ? 'Edit proposed scope' : prior ? 'Revise proposal' : 'Propose a roadmap'}
    >
      {entity ? (
        <EntityForm
          key={entity.id}
          entity={entity}
          scope={scope}
          cancel={() => edit(undefined)}
          apply={(x) => {
            const values = scope[kind]
            change({
              ...scope,
              [kind]: values.some((i) => i.id === x.id)
                ? values.map((i) => (i.id === x.id ? x : i))
                : [...values, x],
            })
          }}
        />
      ) : (
        <>
          {!prior && !r.project && !dirty && (
            <Pick
              label="Target project"
              value={target}
              placeholder="Create on approval"
              options={d.projects.map((x) => [x.id, x.name])}
              set={(id) => {
                const next = head(d, id)
                choose(id)
                setBase(next?.id ?? null)
                set(mergePlan(next?.scope ?? empty()))
                jump(1)
              }}
            />
          )}
          {target ? (
            <p className="call">
              {d.projects.find((x) => x.id === target)?.name} ·{' '}
              {active ? 'Based on roadmap v' + active.version : 'First roadmap'}
            </p>
          ) : (
            <ProjectFields p={template} set={design} />
          )}
          {superseded && (
            <p className="problem">
              The approved version changed during editing. Close this draft and review the new baseline
              before submitting.
            </p>
          )}
          {stale && (
            <>
              <p className="problem">
                This draft was based on an older roadmap. Review every difference below. Carry forward
                any newer work you want to keep before proposing this replacement.
              </p>
              <Comparison before={active?.scope ?? empty()} after={scope} />
            </>
          )}
          <Field
            label="Reason for change"
            value={reason}
            set={why}
            placeholder="What should change, and why?"
          />
          {!!options.length && (
            <Checks
              label="Pinned plans"
              values={scope.plans}
              set={(v) => {
                const add = v.find((x) => !scope.plans.includes(x))
                const plan = d.plans.find((x) => x.id === add)
                change({
                  ...scope,
                  plans: v.filter(
                    (x) => !plan || x === add || d.plans.find((y) => y.id === x)?.plan !== plan.plan
                  ),
                })
              }}
              options={options}
            />
          )}
          <div className="ptabs">
            {groups.map((k) => (
              <button
                key={k}
                aria-current={kind === k ? 'page' : undefined}
                onClick={() => {
                  switchTo(k)
                  jump(1)
                }}
              >
                {names[k]}s · {scope[k].length}
              </button>
            ))}
          </div>
          {scope[kind].slice((page - 1) * 6, page * 6).map((x) => (
            <div key={x.id} className="bar line">
              <div>
                <b>{x.name}</b>
                <small>
                  {'sprint' in x
                    ? scope.sprints.find((s) => s.id === x.sprint)?.name || 'Backlog'
                    : short(x.id)}
                </small>
              </div>
              <div className="actions">
                <button className="link" onClick={() => edit(x)}>
                  Edit
                </button>
                <button
                  onClick={() => {
                    if (kind === 'items' && scope.items.some((i) => i.dependencies.includes(x.id)))
                      return fail('Remove dependent links first.')
                    if (kind === 'sprints' && scope.items.some((i) => i.sprint === x.id))
                      return fail('Reassign the items first.')
                    if (kind === 'milestones' && scope.sprints.some((i) => i.milestone === x.id))
                      return fail('Remove the milestone from sprints first.')
                    change({ ...scope, [kind]: scope[kind].filter((i) => i.id !== x.id) })
                    jump(1)
                  }}
                >
                  Remove
                </button>
              </div>
            </div>
          ))}
          <Pages total={scope[kind].length} size={6} page={page} set={jump} />
          <div className="bar">
            <Button variant="outline" onClick={() => edit(newEntity(kind))}>
              Add {names[kind]}
            </Button>
            <Button disabled={busy || superseded} onClick={submit}>
              Submit for review
            </Button>
          </div>
          <small>Edits stay here until submission. Only approval changes the project.</small>
        </>
      )}
    </Window>
  )
}
function describe(x: Entity, scope: ScopeData) {
  if ('criteria' in x)
    return [
      x.name,
      scope.sprints.find((s) => s.id === x.sprint)?.name || 'Backlog',
      x.due || 'Undated',
      'Spec · ' + x.spec,
      'Criteria · ' + x.criteria.join(' / '),
      'Tasks · ' + (x.tasks.join(' / ') || 'None'),
      'Depends on · ' +
        (x.dependencies.map((id) => scope.items.find((i) => i.id === id)?.name).join(', ') || 'None'),
      'Labels · ' + (x.labels.join(', ') || 'None'),
    ].join('\n')
  if ('goal' in x)
    return [
      x.name,
      x.goal,
      x.start + ' – ' + x.end,
      x.spec,
      'Requirements · ' + x.requirements.join(' / '),
      scope.milestones.find((m) => m.id === x.milestone)?.name,
    ]
      .filter(Boolean)
      .join('\n')
  return [x.name, x.date].join(' · ')
}
export function Comparison({ before, after }: { before: ScopeData; after: ScopeData }) {
  const { d } = useP()
  const [page, jump] = useState(1)
  const changes: { title: string; old: string; next: string }[] = []
  const label = (id: string) => {
    const p = d.plans.find((x) => x.id === id)
    return p ? p.fields.Title + ' · v' + p.version : id
  }
  if (!isEqual(before.plans, after.plans))
    changes.push({
      title: 'Plans',
      old: before.plans.map(label).join(', '),
      next: after.plans.map(label).join(', '),
    })
  for (const k of groups) {
    const ids = new Set([...before[k], ...after[k]].map((x) => x.id))
    for (const id of ids) {
      const a = before[k].find((x) => x.id === id),
        b = after[k].find((x) => x.id === id)
      if (isEqual(a, b)) continue
      changes.push({
        title: (a && b ? 'Changed ' : a ? 'Removed ' : 'Added ') + names[k] + ' · ' + short(id),
        old: a ? describe(a, before) : '',
        next: b ? describe(b, after) : '',
      })
    }
  }
  return (
    <div>
      <b>
        {changes.length ? changes.length + ' scope changes' : 'Empty roadmap · no scope differences'}
      </b>
      {changes.slice((page - 1) * 4, page * 4).map((x, i) => (
        <div className="line" key={i}>
          <small>{x.title}</small>
          {x.old && <del>{x.old}</del>}
          {x.next && <ins>{x.next}</ins>}
        </div>
      ))}
      <Pages
        total={changes.length}
        page={Math.min(page, Math.max(1, Math.ceil(changes.length / 4)))}
        set={jump}
        size={4}
      />
    </div>
  )
}
export function Review() {
  const { d, r, save, busy } = useP(),
    { open } = useNav()
  const p = d.proposals.find((x) => x.id === r.id)
  const [reason, set] = useState(''),
    [original, show] = useState(false)
  if (!p) return <Window title="Proposal unavailable">Access denied or proposal unavailable.</Window>
  const project = d.projects.find((x) => x.id === p.project) ?? p.blueprint
  const current = head(d, p.project || '')
  const result = status(d, p),
    stale = result === 'Needs review'
  const decision = d.decisions.find((x) => x.proposal === p.id)
  const base = d.roadmaps.find((x) => x.id === p.base)
  const pub = d.roadmaps.find((x) => x.proposal === p.id)
  const editions = d.proposals.filter((x) => x.draft === p.draft)
  return (
    <Window title="Review proposal" wide>
      <div className="bar">
        <h3>
          {project?.name} · {project?.domain}
        </h3>
        <span className="pill">{result}</span>
      </div>
      <small>
        Draft v{p.edition} · {p.actor} · {stamp(p.created)} ·{' '}
        {base ? 'Based on v' + base.version : 'New roadmap'}
      </small>
      {editions.length > 1 && (
        <Pick
          label="Draft history"
          value={p.id}
          set={(id) => open('review', id)}
          options={editions.map((x) => [x.id, 'v' + x.edition + ' · ' + x.reason])}
        />
      )}
      <p>{p.reason}</p>
      {p.blueprint && (
        <div className="call">
          Creates a project on approval. {p.blueprint.summary}
          {p.blueprint.docs.map((id) => (
            <small key={id}>{d.docs.find((x) => x.id === id)?.title}</small>
          ))}
          {p.blueprint.links.map((l) => (
            <small key={l.url}>{l.url}</small>
          ))}
        </div>
      )}
      {stale && (
        <div className="problem">
          A newer roadmap won approval. Compare against v{current?.version} and revise before publishing.{' '}
          <button className="link" onClick={() => show(!original)}>
            {original ? 'Compare with latest' : 'Show original base'}
          </button>
        </div>
      )}
      <Comparison
        key={String(original)}
        before={(stale && !original ? current : base)?.scope ?? empty()}
        after={p.scope}
      />
      {decision && (
        <p>
          {decision.result} by {decision.actor} · {stamp(decision.created)} · {decision.reason}
        </p>
      )}
      {pub && <Button onClick={() => go({ project: pub.project })}>Open project</Button>}
      {['Pending', 'Needs review'].includes(result) && (
        <>
          <Field label="Decision reason" value={reason} set={set} />
          <div className="actions">
            <Button
              disabled={busy || stale || !reason.trim()}
              onClick={() =>
                save('approve', { proposal: p.id, reason }, (x) => go({ project: x.project }))
              }
            >
              Approve roadmap
            </Button>
            <Button
              variant="outline"
              disabled={busy || !reason.trim()}
              onClick={() => save('reject', { proposal: p.id, reason })}
            >
              Reject
            </Button>
          </div>
        </>
      )}
      {!['Approved', 'Superseded'].includes(result) && (
        <button className="link" onClick={() => open('builder', p.id)}>
          Revise draft
        </button>
      )}
    </Window>
  )
}
