import { useEffect, useState } from 'react'
import {
  Table2,
  Columns3,
  CalendarDays,
  SlidersHorizontal,
  Search,
  ChevronRight,
  Flag,
  CalendarOff,
  ChevronLeft,
  ArrowRight,
  GripVertical,
  ArrowUpDown,
} from 'lucide-react'
import {
  Button,
  Pages,
  Window,
  Pick,
  Field,
  day,
  stamp,
  go,
  path,
  useP,
  useNav,
  short,
  transitions,
  workflow,
  head,
  rows,
  accepted,
  type Row,
  type Roadmap,
  type Project,
} from './shared'
import { Comparison } from './Studio'
import { planningRows } from './scope'
import { BookOpen, FolderKanban } from 'lucide-react'

export function Progress({ done, total }: { done: number; total: number }) {
  return total ? (
    <span className="ratio">
      <progress aria-label="Accepted items" max={total} value={done} />
      <span>
        {done}/{total}
      </span>
    </span>
  ) : (
    <small>No approved items</small>
  )
}
function Badge({ row }: { row: Row }) {
  return (
    <div className="badges">
      <span className={'pill ' + (row.state && accepted(row.state) ? 'ok' : '')}>{row.status}</span>
      {row.blocked > 0 && (
        <span className="pill stop">{row.item ? 'Blocked' : row.blocked + ' blocked'}</span>
      )}
      {row.review > 0 && <span className="pill attention">Review required</span>}
    </div>
  )
}
export function Views({ project, road }: { project?: Project; road?: Roadmap }) {
  const { d, r } = useP(),
    { open } = useNav()
  const level = project ? r.level || 'Items' : 'Projects'
  const gallery = level === 'Projects' || level === 'Roadmaps'
  const view = r.view === 'Gallery' && !gallery ? 'Table' : r.view || (gallery ? 'Gallery' : 'Table')
  const filter = { ...r, level }
  const records = planningRows(d, filter)
  const base = planningRows(d, { project: r.project, road: r.road, level, sprint: r.sprint, milestone: r.milestone })
  const update = (params: Record<string, string>) => go({ ...r, page: '', selected: '', ...params })
  const [q, query] = useState(r.q || '')
  useEffect(() => query(r.q || ''), [r.q])
  const labels = [...new Set(base.flatMap((x) => x.labels))]
  const statuses = [...new Set(base.map((x) => x.status))]
  const select = (row: Row) => {
    if (level === 'Projects') go({ project: row.id })
    else open('detail', row.id, { selected: row.id })
  }
  const key = r.sort || 'name'
  records.sort((a, b) => {
    const field = (x: Row) =>
      key === 'progress'
        ? x.total
          ? x.done / x.total
          : 0
        : key === 'date'
          ? x.date || '9999'
          : key === 'status'
            ? x.status
            : x.name
    return (
      (String(field(a)).localeCompare(String(field(b)), 'en', { numeric: key !== 'progress' }) ||
        a.id.localeCompare(b.id)) * (r.desc ? -1 : 1)
    )
  })
  const active = !!(r.q || r.label || r.status || r.metric || r.sprint || r.milestone)
  const milestone = road?.scope.milestones.find((entry) => entry.id === r.milestone)
  const selected = records.find((x) => x.id === r.id) ?? base.find((x) => x.id === r.id)
  return (
    <section className={'planningView planning' + level} aria-label={level}>
      <div className="bar viewBar">
        <div className="viewTitle">
          {project && <h2>{level}</h2>}
          {milestone && <p>{milestone.name}</p>}
        <div className="actions">
          {project && (
            <select
              aria-label="Planning level"
              value={level}
              onChange={(e) => go({ project: project.id, road: r.road, level: e.target.value, view })}
            >
              <option>Items</option>
              <option>Sprints</option>
              <option>Milestones</option>
              <option>Roadmaps</option>
            </select>
          )}
          <small aria-live="polite">
            {records.length} {level.toLowerCase()}
          </small>
        </div>
        </div>
        <div className="switch">
          {gallery && <button aria-pressed={view === 'Gallery'} onClick={() => go({ ...r, view: 'Gallery' })}><FolderKanban /> Cards</button>}
          {(
            [
              ['Table', Table2],
              ['Kanban', Columns3],
              ['Calendar', CalendarDays],
            ] as const
          ).map(([name, Icon]) => (
            <button key={name} aria-pressed={view === name} onClick={() => go({ ...r, view: name })}>
              <Icon />
              {name}
            </button>
          ))}
        </div>
      </div>
      <form
        className="pfilters"
        onSubmit={(e) => {
          e.preventDefault()
          update({ q: q.trim() })
        }}
      >
        <div className="psearch">
          <input
            aria-label="Search records"
            placeholder={'Search ' + level.toLowerCase() + '…'}
            value={q}
            onChange={(e) => query(e.target.value)}
          />
          <button aria-label="Search">
            <Search />
          </button>
        </div>
        {level === 'Items' && (
          <select
            aria-label="Sprint filter"
            value={r.sprint || ''}
            onChange={(e) => update({ sprint: e.target.value })}
          >
            <option value="">All work</option>
            {!milestone && <option value="backlog">Unscheduled backlog</option>}
            {road?.scope.sprints.filter((entry) => !milestone || entry.milestone === milestone.id).map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        )}
        <select
          aria-label="Status filter"
          value={r.status || ''}
          onChange={(e) => update({ status: e.target.value })}
        >
          <option value="">{level === 'Projects' ? 'All domains' : 'All statuses'}</option>
          {statuses.map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
        <select
          aria-label="Label filter"
          value={r.label || ''}
          onChange={(e) => update({ label: e.target.value })}
        >
          <option value="">All labels</option>
          {labels.map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
        <select
          aria-label="Focus filter"
          value={r.metric || ''}
          onChange={(e) => update({ metric: e.target.value })}
        >
          <option value="">All records</option>
          <option value="blocked">Blocked</option>
          <option value="accepted">Accepted</option>
          <option value="review">Needs review</option>
          <option value="proof">With evidence</option>
          <option value="undated">Undated</option>
        </select>
        {active && (
          <button
            type="button"
            className="link"
            onClick={() => go({ view, level, project: r.project, road: r.road })}
          >
            Clear
          </button>
        )}
      </form>
      {!records.length && view !== 'Calendar' ? (
        <section className="nothing">
          <h3>
            {active
              ? 'No matching records'
              : project
                ? 'No approved ' + level.toLowerCase()
                : 'Start your first project'}
          </h3>
          <p>
            {active
              ? 'Clear a filter or try another search.'
              : project
                ? 'Add work in a proposal. Review it before publishing.'
                : 'Start empty, or turn an idea into a plan and review its first roadmap.'}
          </p>
          {!active && (
            <Button onClick={() => open(project ? 'builder' : 'project')}>
              {project ? 'Propose roadmap' : 'Create a project'}
            </Button>
          )}
        </section>
      ) : view === 'Gallery' ? (
        <PlanningGallery records={records} />
      ) : view === 'Table' ? (
        <Grid records={records} select={select} />
      ) : view === 'Kanban' ? (
        <Board {...{ records, select, project, road, level }} />
      ) : (
        <Calendar {...{ records, select, road, level }} />
      )}
      {r.mode === 'detail' &&
        (selected && project ? (
          <Detail row={selected} project={project} />
        ) : (
          <Window title="Record unavailable">Clear the current filter or reopen the list.</Window>
        ))}
    </section>
  )
}

function PlanningGallery({ records }: { records: Row[] }) {
  return (
    <div className="planningGallery">
      {records.map((record) => {
        const isRoadmap = record.level === 'Roadmaps'
        const href = path(isRoadmap ? {
          project: record.project,
          road: record.status === 'Active' ? '' : record.id,
          scopeKind: 'Roadmap',
        } : { project: record.id })
        return (
          <article key={record.id} className="planningCard">
            <div className="bar">
              {isRoadmap ? <BookOpen aria-hidden="true" /> : <FolderKanban aria-hidden="true" />}
              <Badge row={record} />
            </div>
            <h3><a href={href}>{record.name}</a></h3>
            {record.group && <p>{record.group}</p>}
            <div className="bar planningCardFoot">
              <Progress {...record} />
              <a className="link" href={href}>{isRoadmap ? 'Open overview' : 'Open project'} <ArrowRight /></a>
            </div>
          </article>
        )
      })}
    </div>
  )
}

type Display = { records: Row[]; select: (row: Row) => void }
function Grid({ records, select }: Display) {
  const { r } = useP()
  const optional = ['Group', 'Status', 'Dates', 'Progress', 'Labels']
  const columns =
    r.cols === undefined ? optional.slice(0, 4) : r.cols.split(',').filter((x) => optional.includes(x))
  const page = Math.max(1, Math.min(Math.ceil(records.length / 10), Math.floor(Number(r.page)) || 1))
  const visible = records.slice((page - 1) * 10, page * 10)
  const [options, toggle] = useState(false)
  useEffect(() => {
    if (r.selected && !r.mode) document.getElementById('row-' + r.selected)?.focus()
  }, [r.mode, r.selected])
  const sort = (label: string, name: string) => (
    <button
      onClick={() => go({ ...r, sort: name, desc: r.sort === name && !r.desc ? '1' : '', page: '' })}
    >
      {label}
      {r.sort === name ? r.desc ? ' ↓' : ' ↑' : <ArrowUpDown />}
    </button>
  )
  return (
    <>
      <div className="bar tableOptions">
        <small>
          {page} / {Math.ceil(records.length / 10)} pages
        </small>
        <button onClick={() => toggle(!options)} aria-expanded={options}>
          <SlidersHorizontal />
          Columns
        </button>
      </div>
      {options && (
        <div className="checks inlineChecks">
          {optional.map((x) => (
            <label key={x}>
              <input
                type="checkbox"
                checked={columns.includes(x)}
                onChange={() =>
                  go({
                    ...r,
                    cols:
                      (columns.includes(x) ? columns.filter((v) => v !== x) : [...columns, x]).join(
                        ','
                      ) || '-',
                  })
                }
              />
              {x}
            </label>
          ))}
        </div>
      )}
      <div className="pgrid">
        <table>
          <thead>
            <tr>
              <th>{sort('Name', 'name')}</th>
              {columns.map((c) => (
                <th key={c} className={['Group', 'Labels'].includes(c) ? 'staticCol' : ''}>
                  {['Group', 'Labels'].includes(c)
                    ? c
                    : sort(c, c === 'Dates' ? 'date' : c.toLowerCase())}
                </th>
              ))}
              <th />
            </tr>
          </thead>
          <tbody>
            {visible.map((x) => (
              <tr
                key={x.id}
                data-record={x.id}
                className={r.selected === x.id ? 'selected' : ''}
                onClick={() => select(x)}
              >
                <td>
                  <button
                    id={'row-' + x.id}
                    className="nameBtn"
                    onClick={(e) => {
                      e.stopPropagation()
                      select(x)
                    }}
                  >
                    {x.name}
                  </button>
                  <small>
                    {short(x.id)}
                    {x.level === 'Projects' && (x.version ? ' · v' + x.version : ' · Empty')}
                  </small>
                </td>
                {columns.map((c) => (
                  <td key={c} data-label={c}>
                    {c === 'Group' ? (
                      <span className="clamp">{x.group || '—'}</span>
                    ) : c === 'Status' ? (
                      <Badge row={x} />
                    ) : c === 'Progress' ? (
                      x.item ? (
                        <small>{x.state?.proof ? 'Evidence saved' : 'No evidence'}</small>
                      ) : (
                        <Progress {...x} />
                      )
                    ) : c === 'Labels' ? (
                      x.labels.join(', ') || '—'
                    ) : (
                      <small>
                        {x.from ? day(x.from) + ' – ' : ''}
                        {day(x.date)}
                      </small>
                    )}
                  </td>
                ))}
                <td>
                  <ChevronRight />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pages
        total={records.length}
        page={page}
        set={(n) => go({ ...r, page: String(n), selected: '' })}
      />
    </>
  )
}
function Board({
  records,
  select,
  project,
  road,
  level,
}: Display & { project?: Project; road?: Roadmap; level: string }) {
  const { d, save, fail, busy } = useP(),
    { open } = useNav()
  const interactive = project && level === 'Items' && head(d, project.id)?.id === road?.id
  const lanes =
    project && level === 'Items' ? workflow(project.domain) : [...new Set(records.map((x) => x.status))]
  function move(x: Row, next: string) {
    if (!interactive || busy || !next || x.status === next) return
    if (!transitions(project.domain, x.status).includes(next))
      return fail('Move one stage at a time. The card stayed in its current column.')
    if (next === lanes.at(-1)) return open('detail', x.id, { selected: x.id })
    void save('activity', {
      project: x.project,
      road: x.road,
      item: x.id,
      seq: x.seq,
      action: 'Status',
      status: next,
    }).finally(() => requestAnimationFrame(() => document.getElementById('card-' + x.id)?.focus()))
  }
  return (
    <>
      {interactive && (
        <small className="boardHelp">
          Drag, tap the arrow or focus a title and use ← or →. Open a card to submit proof or propose a
          new sprint.
        </small>
      )}
      <div className="board">
        {lanes.map((lane, i) => {
          const cards = records.filter((x) => x.status === lane)
          return (
            <section
              key={lane}
              data-lane={lane}
              onDragOver={(e) => {
                if (interactive) e.preventDefault()
              }}
              onDrop={(e) => {
                e.preventDefault()
                const item = records.find(
                  (x) => x.id === e.dataTransfer.getData('application/x-argus-item')
                )
                if (item) move(item, lane)
              }}
            >
              <div className="bar">
                <b>{lane}</b>
                <span>{cards.length}</span>
              </div>
              {cards.map((x) => (
                <div
                  className="pcard"
                  key={x.id}
                  data-record={x.id}
                  draggable={!!interactive}
                  onDragStart={(e) => e.dataTransfer.setData('application/x-argus-item', x.id)}
                >
                  <div className="bar">
                    <small>{short(x.id)}</small>
                    {interactive && <GripVertical />}
                  </div>
                  <button
                    className="nameBtn"
                    id={'card-' + x.id}
                    onKeyDown={(e) => {
                      if (interactive && ['ArrowLeft', 'ArrowRight'].includes(e.key)) {
                        e.preventDefault()
                        move(x, lanes[i + (e.key === 'ArrowLeft' ? -1 : 1)])
                      }
                    }}
                    onClick={() => select(x)}
                  >
                    {x.name}
                  </button>
                  <small className="clamp">{x.group}</small>
                  {x.item ? (
                    <>
                      <div className="badges">
                        {x.labels.map((t) => (
                          <span className="pill" key={t}>
                            {t}
                          </span>
                        ))}
                        {!!x.blocked && <span className="pill stop">Blocked</span>}
                        {!!x.review && <span className="pill attention">Review required</span>}
                      </div>
                      <div className="bar">
                        <small>{x.date && day(x.date)}</small>
                        {interactive && i < lanes.length - 1 && (
                          <button
                            title={'Advance to ' + lanes[i + 1]}
                            aria-label={'Advance ' + x.name}
                            onClick={() => move(x, lanes[i + 1])}
                          >
                            <ArrowRight />
                          </button>
                        )}
                      </div>
                    </>
                  ) : (
                    <Progress {...x} />
                  )}
                </div>
              ))}
              {!cards.length && <small>No cards</small>}
            </section>
          )
        })}
      </div>
    </>
  )
}
function Calendar({ records, select, road, level }: Display & { road?: Roadmap; level: string }) {
  const { open } = useNav(),
    { d } = useP()
  const spans = road?.scope.sprints.filter((s) => s.start) ?? []
  const dates = [...new Set(records.map((x) => x.from || x.date))].sort((a, b) =>
    (a || 'Z').localeCompare(b || 'Z')
  )
  const canChange = road && head(d, road.project)?.id === road.id
  return (
    <div className="agenda">
      {road && (
        <div className="periods">
          {level === 'Items' &&
            spans.map((s) => (
              <button
                key={s.id}
                disabled={!canChange}
                onClick={() => open('builder', '', { editKey: s.id, kind: 'sprints' })}
              >
                {s.name} · {day(s.start)} – {day(s.end)}
              </button>
            ))}
          {road.scope.milestones.filter((m) => m.date).map((m) => (
            <button
              key={m.id}
              disabled={!canChange}
              className="milestone"
              onClick={() => open('builder', '', { editKey: m.id, kind: 'milestones' })}
            >
              <Flag />
              {m.name} · {day(m.date)}
            </button>
          ))}
        </div>
      )}
      {dates.map((date) => (
        <AgendaGroup key={date || 'none'} date={date}
          records={records.filter((x) => (x.from || x.date) === date)} select={select} />
      ))}
      {!dates.length && <div className="nothing">No records in this calendar.</div>}
    </div>
  )
}
function AgendaGroup({ date, records, select }: Display & { date: string }) {
  const [page, setPage] = useState(1)
  const size = 12
  const current = Math.min(page, Math.max(1, Math.ceil(records.length / size)))
  const visible = records.slice((current - 1) * size, current * size)
  return (
    <section>
      <h3>
        {date ? <CalendarDays /> : <CalendarOff />}
        {day(date)} <span className="pill">{records.length}</span>
      </h3>
      <div>
        {visible.map((x) => (
          <button className="appointment" key={x.id} data-record={x.id} onClick={() => select(x)}>
            <b>{x.name}</b>
            <small>
              {x.from ? 'Through ' + day(x.date) : x.date ? 'Due · ' + day(x.date) : x.group || 'Unscheduled'}
              {x.state?.forecast && ' · Forecast ' + day(x.state.forecast)}
            </small>
            <Badge row={x} />
          </button>
        ))}
        <Pages total={records.length} page={current} set={setPage} size={size} />
      </div>
    </section>
  )
}
function Detail({ row: x, project: p }: { row: Row; project: Project }) {
  const { r, d, save, busy } = useP(),
    { open } = useNav()
  const road = d.roadmaps.find((a) => a.id === x.road)!
  const active = head(d, p.id)?.id === x.road
  const [note, write] = useState(''),
    [date, set] = useState(x.state?.forecast || ''),
    [confirm, check] = useState(false)
  const [verb, act] = useState('Comment')
  const [other, choose] = useState(road.predecessor || '')
  const before = d.roadmaps.find((a) => a.id === other)
  const history = d.events.filter((e) => e.item === x.id && e.version <= road.version)
  const sprint = road.scope.sprints.find((s) => s.id === x.id)
  const legal = transitions(p.domain, x.status)
  const filteredOut = !rows(d, { ...r, level: r.level || 'Items' }).some((row) => row.id === x.id)
  function record(action: string, status?: string) {
    save(
      'activity',
      {
        action,
        item: x.id,
        road: road.id,
        project: x.project,
        seq: x.seq,
        note,
        date,
        status,
        confirmed: confirm,
      },
      () => {
        write('')
        check(false)
        act('Comment')
      }
    )
  }
  return (
    <Window title={x.name} wide>
      {filteredOut && (
        <p role="status" className="call">
          Saved. This record is now outside the selected filters.
        </p>
      )}
      <div className="bar">
        <small>
          {short(x.id)} · Roadmap v{x.version}
          {!active && ' · Historical'}
        </small>
        <Badge row={x} />
      </div>
      {x.item ? (
        <>
          <small>
            {x.group} · {x.date ? 'Due ' + day(x.date) : 'Undated'} · Specification{' '}
            {short(x.item.specId!)}
          </small>
          <p>{x.item.spec}</p>
          <b>Acceptance criteria</b>
          <ul>
            {x.item.criteria.map((c, i) => (
              <li key={i}>{c}</li>
            ))}
          </ul>
          {!!x.item.tasks.length && (
            <>
              <b>Tasks</b>
              <ul>
                {x.item.tasks.map((t, i) => (
                  <li key={i}>{t}</li>
                ))}
              </ul>
            </>
          )}
          {!!x.item.dependencies.length && (
            <p>
              Depends on{' '}
              {x.item.dependencies
                .map((id) => road.scope.items.find((i) => i.id === id)?.name)
                .join(', ')}
            </p>
          )}
          {x.state?.blocker && <p className="problem">{x.state.blocker}</p>}
          {x.state?.proof && <p className="call">Evidence · {x.state.proof}</p>}
          {x.state?.forecast && <small>Operational forecast · {day(x.state.forecast)}</small>}
          {active && (
            <>
              <Field label="Activity note or acceptance evidence" value={note} set={write} long />
              {legal.includes(workflow(p.domain).at(-1)!) && (
                <label className="confirm">
                  <input type="checkbox" checked={confirm} onChange={(e) => check(e.target.checked)} />I
                  verified these criteria against the evidence above.
                </label>
              )}
              <div className="actions">
                {legal.map((v, i) => (
                  <Button
                    key={v}
                    disabled={busy}
                    variant={i ? 'outline' : 'default'}
                    onClick={() => record('Status', v)}
                  >
                    Move to {v}
                  </Button>
                ))}
              </div>
              <div className="actions">
                <select aria-label="Activity type" value={verb} onChange={(e) => act(e.target.value)}>
                  {[
                    'Comment',
                    'Evidence',
                    'Forecast',
                    ...(accepted(x.state!) ? [] : [x.state?.blocker ? 'Unblock' : 'Block']),
                  ].map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
                {verb === 'Forecast' && (
                  <input
                    aria-label="Forecast date"
                    type="date"
                    value={date}
                    onChange={(e) => set(e.target.value)}
                  />
                )}
                <Button variant="outline" disabled={busy} onClick={() => record(verb)}>
                  Record activity
                </Button>
              </div>
              <button
                className="link"
                onClick={() => open('builder', '', { kind: 'items', editKey: x.id })}
              >
                Propose sprint, date or specification change →
              </button>
            </>
          )}
          <details>
            <summary>Activity history · {history.length}</summary>
            {history.map((e) => (
              <div key={e.id} className="line">
                <b>
                  {e.action} · {e.state.status}
                </b>
                <small>
                  {e.actor} · {stamp(e.created)} · v{e.version} · {short(e.spec)}
                </small>
                <p>{e.note || e.state.forecast}</p>
              </div>
            ))}
          </details>
        </>
      ) : sprint ? (
        <>
          <p>{sprint.goal}</p>
          <p>{sprint.spec}</p>
          <small>
            {day(sprint.start)} – {day(sprint.end)} · Spec {short(sprint.specId!)}
          </small>
          <ul>
            {sprint.requirements.map((t, i) => (
              <li key={i}>{t}</li>
            ))}
          </ul>
          <Progress {...x} />
          <div className="actions">
            <Button
              onClick={() =>
                go({ project: p.id, road: x.road, level: 'Items', sprint: x.id, view: r.view })
              }
            >
              Open items
            </Button>
            {active && (
              <Button
                variant="outline"
                onClick={() => open('builder', '', { kind: 'sprints', editKey: x.id })}
              >
                Propose changes
              </Button>
            )}
          </div>
        </>
      ) : (
        <>
          <p>{road.reason}</p>
          <small>
            {road.actor} · {stamp(road.created)}
          </small>
          <Pick
            label="Compare against"
            value={other}
            set={choose}
            options={d.roadmaps
              .filter((a) => a.project === p.id && a.id !== road.id)
              .map((a) => [a.id, 'Roadmap v' + a.version])}
            placeholder="Empty baseline"
          />
          <Comparison
            key={other}
            before={before?.scope ?? { items: [], sprints: [], milestones: [], plans: [] }}
            after={road.scope}
          />
          <Button onClick={() => go({ project: p.id, road: x.road, level: 'Items' })}>Open items</Button>
        </>
      )}
    </Window>
  )
}
