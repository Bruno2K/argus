import { ResourceSelect, documentOptions } from '../components/ui/resource-picker'
import { Ideas } from './Ideas'
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Plus, Lightbulb, Files, GitPullRequest, FolderKanban } from 'lucide-react'
import { api } from '../library/common'
import type { Detail } from '../library/Reader'
import {
  useP,
  useNav,
  Button,
  Checks,
  Field,
  Pick,
  Pages,
  Pins,
  Window,
  stamp,
  go,
  path,
  domains,
  fields,
  latest,
  status,
  type Pin,
  type PlanFields,
  type Blueprint,
  type Plan,
} from './shared'
export function IdeaForm() {
  const { d, r, save, busy } = useP()
  const { close } = useNav()
  const sourceReturn = r.sourceReturn?.startsWith('#/documents?') ? r.sourceReturn : ''
  const [title, name] = useState(''),
    [note, write] = useState(''),
    [pins, set] = useState<Pin[]>([])
  const [doc, choose] = useState(d.docs.some((x) => x.id === r.source) ? r.source : ''),
    [anchor, select] = useState(r.anchor || '')
  const passages = useQuery({
    queryKey: ['planning', 'passages', doc, doc === r.source ? r.rev : null],
    retry: false,
    staleTime: 0,
    enabled: !!doc,
    queryFn: () =>
      api<Detail>(
        'doc/' +
          encodeURIComponent(doc) +
          (r.rev && doc === r.source ? '?rev=' + encodeURIComponent(r.rev) : '')
      ),
  })
  const rev = passages.data?.rev
  const inline = (n: { text?: string; content?: any[] }): string =>
    n.text ?? n.content?.map(inline).join(' ') ?? ''
  const options =
    rev?.body.content?.map(
      (n, i) =>
        [
          n.attrs?.id,
          i +
            1 +
            '. ' +
            (inline(n).replace(/\s+/g, ' ').trim() || n.attrs?.name || n.type).slice(0, 130),
        ] as [string, string]
    ) ?? []
  const match = options.find((a) => a[0] === anchor)
  return (
    <Window
      title="Capture idea"
      onClose={() => {
        if (sourceReturn) location.hash = sourceReturn
        else close()
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault()
          save(
            'idea',
            {
              title,
              note,
              pins: pins.map(({ document, version, anchor }) => ({ document, version, anchor })),
            },
            (result) => go({ tab: 'Ideas', id: result.id })
          )
        }}
      >
        <Field label="Idea title" value={title} set={name} required />
        <Field long label="Notes" value={note} set={write} />
        <fieldset className="ideaSources">
          <legend>Optional source</legend>
        <ResourceSelect
          label="Source document"
          value={doc}
          onChange={(v) => {
            choose(v)
            select('')
          }}
          options={documentOptions(d.docs)}
          placeholder="Standalone idea"
        />
        {doc && (
          <>
            <Pick
              label="Passage"
              value={anchor}
              set={select}
              options={options}
              placeholder={passages.error ? 'Source unavailable' : 'Choose a passage'}
            />
            <Button
              type="button"
              variant="outline"
              disabled={
                !match ||
                !rev ||
                pins.some((p) => p.document === doc && p.anchor === anchor && p.version === rev.version)
              }
              onClick={() => {
                set([
                  ...pins,
                  {
                    document: doc,
                    version: rev!.version,
                    anchor,
                    title: d.docs.find((x) => x.id === doc)?.title,
                    excerpt: match![1],
                  },
                ])
                select('')
                choose('')
              }}
            >
              Pin passage
            </Button>
          </>
        )}
        {pins.map((p, i) => (
          <div className="bar" key={i}>
            <Pins pins={[p]} />
            <button className="link" type="button" onClick={() => set(pins.filter((x) => x !== p))}>
              Remove
            </button>
          </div>
        ))}
        </fieldset>
        <div className="formFooter">
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              if (sourceReturn) location.hash = sourceReturn
              else close()
            }}
          >
            Cancel
          </Button>
          <Button disabled={busy || !!doc}>Save idea</Button>
        </div>
        {doc && <small>Pin the selected passage or choose Standalone idea.</small>}
      </form>
    </Window>
  )
}
export function PlanForm() {
  const { d, r, save, busy } = useP(),
    old = d.plans.find((p) => p.id === r.id)
  const [newPlan] = useState(() => crypto.randomUUID())
  const { close } = useNav()
  const [ideas, set] = useState(old?.ideas ?? (r.source ? [r.source] : [])),
    [values, change] = useState<PlanFields>(
      old?.fields ?? (Object.fromEntries(fields.map((k) => [k, ''])) as PlanFields)
    )
  return (
    <Window title={old ? 'Revise plan' : 'New plan'} wide>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          save('plan', { base: old?.id, plan: old?.plan ?? newPlan, ideas, fields: values }, (result) =>
            go({ tab: 'Plans', mode: 'planView', id: result.id })
          )
        }}
      >
        <Checks
          label="Ideas"
          values={ideas}
          set={set}
          locked={old?.ideas}
          options={d.ideas.map((i) => [i.id, i.title])}
        />
        {!d.ideas.length && (
          <a className="link" href={path({ tab: 'Ideas', mode: 'idea' })}>
            Capture the first idea
          </a>
        )}
        <div className="pair">
          {fields.map((k) => (
            <Field
              key={k}
              label={k}
              value={values[k]}
              set={(v) => change({ ...values, [k]: v })}
              long={k !== 'Title'}
              required
            />
          ))}
        </div>
        <div className="formFooter">
          <Button type="button" variant="outline" onClick={close}>Cancel</Button>
          <Button disabled={busy || !ideas.length}>Save plan revision</Button>
        </div>
      </form>
    </Window>
  )
}
export function PlanDetails({ plan }: { plan: Plan }) {
  const { d } = useP()
  const versions = d.plans.filter((p) => p.plan === plan.plan && p.id !== plan.id)
  const [version, compare] = useState(versions[0]?.id || '')
  const previous = versions.find((p) => p.id === version)
  return (
    <>
      <small>
        v{plan.version} · {plan.actor} · {stamp(plan.created)}
      </small>
      <p>Project creation and roadmap changes start with a separate proposal.</p>
      <div className="actions">
        <Button variant="outline" asChild>
          <a href={path({ tab: 'Plans', mode: 'builder', planId: plan.id })}>
            Prepare project or roadmap proposal
          </a>
        </Button>
      </div>
      {!!versions.length && (
        <Pick
          label="Compare with"
          value={version}
          set={compare}
          options={versions.map((p) => [p.id, 'v' + p.version + ' · ' + p.fields.Title])}
          placeholder="No comparison"
        />
      )}
      {fields.map((k) => (
        <div className="line" key={k}>
          <b>{k}</b>
          {previous && previous.fields[k] !== plan.fields[k] && <del>{previous.fields[k]}</del>}
          <p>{plan.fields[k]}</p>
        </div>
      ))}
      {d.ideas
        .filter((i) => plan.ideas.includes(i.id))
        .map((i) => (
          <div key={i.id}>
            <b>{i.title}</b>
            {i.note && <p>{i.note}</p>}
            <Pins pins={i.pins} />
          </div>
        ))}
    </>
  )
}
export const blankProject = (): Blueprint => ({
  name: '',
  domain: 'General',
  summary: '',
  docs: [],
  links: [],
})
export function ProjectFields({ p, set }: { p: Blueprint; set: (v: Blueprint) => void }) {
  const { d } = useP()
  return (
    <>
      <div className="pair">
        <Field label="Project name" value={p.name} required set={(name) => set({ ...p, name })} />
        <Pick
          label="Domain"
          value={p.domain}
          set={(v) =>
            set({
              ...p,
              domain: v as Blueprint['domain'],
              links: p.links.filter((l) => l.kind === 'Reference'),
            })
          }
          options={[...domains]}
        />
      </div>
      <Field label="Purpose" value={p.summary} set={(summary) => set({ ...p, summary })} />
      <Checks
        label="Linked documents"
        options={d.docs.map((x) => [x.id, x.title])}
        values={p.docs}
        set={(docs) => set({ ...p, docs })}
      />
      {p.links.map((l, i) => (
        <div key={i} className="bar">
          {p.domain === 'Software' && (
            <Pick
              label="Link type"
              value={l.kind}
              set={(kind) =>
                set({
                  ...p,
                  links: p.links.map((x) => (x === l ? { ...x, kind: kind as typeof l.kind } : x)),
                })
              }
              options={['Reference', 'Repository', 'Infrastructure']}
            />
          )}
          <Field
            label="HTTPS address"
            value={l.url}
            set={(url) => set({ ...p, links: p.links.map((x) => (x === l ? { ...x, url } : x)) })}
            placeholder="https://example.org/reference"
            required
          />
          <button
            type="button"
            className="link"
            onClick={() => set({ ...p, links: p.links.filter((x) => x !== l) })}
          >
            Remove
          </button>
        </div>
      ))}
      <button
        type="button"
        className="link"
        onClick={() => set({ ...p, links: [...p.links, { kind: 'Reference', url: '' }] })}
      >
        + Add reference
      </button>
      <small>Keep credentials out of all fields. Use HTTPS links without tokens or query strings.</small>
    </>
  )
}
export function ProjectForm() {
  const { close } = useNav()
  const [project, set] = useState(blankProject),
    { save, busy } = useP()
  return (
    <Window title="New project">
      <form
        onSubmit={(e) => {
          e.preventDefault()
          save('project', project, (x) => go({ project: x.id }))
        }}
      >
        <ProjectFields p={project} set={set} />
        <div className="formFooter">
          <Button type="button" variant="outline" onClick={close}>Cancel</Button>
          <Button disabled={busy}>Create empty project</Button>
        </div>
      </form>
    </Window>
  )
}
export function Portfolio() {
  const { r, d } = useP(),
    { open } = useNav()
  const tab = r.tab || 'Projects'
  const records = tab === 'Plans' ? latest(d.plans, (x) => x.plan) : d.proposals
  const [page, set] = useState(1)
  return (
    <>
      <div className="bar">
        <h1>Projects</h1>
        <Button
          onClick={() =>
            open(
              tab === 'Ideas'
                ? 'idea'
                : tab === 'Plans'
                  ? 'plan'
                  : tab === 'Proposals'
                    ? 'builder'
                    : 'project'
            )
          }
        >
          <Plus />
          {tab === 'Ideas'
            ? 'Capture idea'
            : tab === 'Plans'
              ? 'New plan'
              : tab === 'Proposals'
                ? 'New proposal'
                : 'New project'}
        </Button>
      </div>
      <div className="ptabs">
        {(
          [
            ['Projects', FolderKanban],
            ['Ideas', Lightbulb],
            ['Plans', Files],
            ['Proposals', GitPullRequest],
          ] as const
        ).map(([k, I]) => (
          <a key={k} aria-current={k === tab ? 'page' : undefined} href={path({ tab: k })}>
            <I />
            {k}
          </a>
        ))}
      </div>
      {tab === 'Ideas' ? (
        <Ideas key={(r.view || 'inbox') + r.id} />
      ) : (
        tab !== 'Projects' && (
          <>
            {!records.length && (
              <div className="nothing">
                {tab === 'Plans'
                  ? 'Combine one or more ideas into a plan.'
                  : 'Propose a new project or revise an approved roadmap.'}
              </div>
            )}
            <div className="deck">
              {records.slice((page - 1) * 8, page * 8).map((x) => (
                <section key={x.id} className="panel">
                  {'fields' in x ? (
                    <>
                      <small>
                        Revision {x.version} · {x.ideas.length} ideas
                      </small>
                      <h3>{x.fields.Title}</h3>
                      <p>{x.fields.Goal}</p>
                      <div className="actions">
                        <button className="link" onClick={() => open('planView', x.id)}>
                          Read & compare
                        </button>
                        <button className="link" onClick={() => open('plan', x.id)}>
                          Revise
                        </button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => open('builder', '', { planId: x.id })}
                        >
                          Propose roadmap
                        </Button>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="bar">
                        <span className="pill">{status(d, x)}</span>
                        <small>Draft v{x.edition}</small>
                      </div>
                      <h3>{x.blueprint?.name || d.projects.find((p) => p.id === x.project)?.name}</h3>
                      <p>{x.reason}</p>
                      <small>
                        {x.scope.sprints.length} sprints · {x.scope.items.length} items
                      </small>
                      <button className="link" onClick={() => open('review', x.id)}>
                        Review proposal →
                      </button>
                    </>
                  )}
                </section>
              ))}
            </div>
            <Pages total={records.length} page={page} set={set} size={8} />
          </>
        )
      )}
    </>
  )
}
