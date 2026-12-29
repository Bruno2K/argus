import { describe, expect, it } from 'vitest'
import { empty, initial, type Activity, type Project, type Roadmap } from '../../../api/src/planning/model'
import { overviewScope, planningRows } from './scope'

const project: Project = { id: 'argus', name: 'Argus', domain: 'Software', summary: '', docs: [], links: [], created: '' }
const road: Roadmap = {
  id: 'road-v2', project: project.id, version: 2, predecessor: 'road-v1', proposal: 'proposal',
  actor: '', created: '', reason: '', scope: {
    ...empty(),
    milestones: [{ id: 'm1', name: 'One', date: '' }, { id: 'm2', name: 'Two', date: '' }],
    sprints: ['s1', 's2', 's3'].map((id, i) => ({
      id, name: id, start: '', end: '', goal: '', spec: '', requirements: [], milestone: i < 2 ? 'm1' : 'm2',
    })),
    items: [['a', 's1'], ['b', 's2'], ['c', 's3'], ['d', '']].map(([id, sprint]) => ({
      id, name: id, sprint, spec: '', due: '', labels: [], criteria: [], tasks: [], dependencies: [],
    })),
  },
}
const older = { ...road, id: 'road-v1', version: 1, predecessor: null }
const events: Activity[] = [{
  project: project.id, item: 'a', version: 2, roadmap: road.id, seq: 1, spec: '',
  state: { ...initial('Software'), status: 'Done', proof: 'accepted' },
  actor: 'owner', note: '', created: '', action: 'Status', id: 'event',
} as Activity]
const data = { projects: [project], roadmaps: [road, older], events }
const items = { project: project.id, road: road.id, level: 'Items' }

describe('project overview scope', () => {
  it('keeps a milestone and its metric links confined to that milestone’s sprints', () => {
    expect(planningRows(data, { ...items, milestone: 'm1' }).map((item) => item.id)).toEqual(['a', 'b'])
    expect(planningRows(data, { ...items, milestone: 'm1', metric: 'accepted' }).map((item) => item.id)).toEqual(['a'])
    expect(planningRows(data, { ...items, milestone: 'm1', sprint: 's3' })).toEqual([])
    expect(planningRows(data, { ...items, milestone: 'm1', level: 'Sprints' }).map((item) => item.id)).toEqual(['s1', 's2'])
  })

  it('uses historical progress and preserves the unscheduled work view', () => {
    expect(planningRows(data, { ...items, road: older.id, milestone: 'm1', metric: 'accepted' })).toEqual([])
    expect(planningRows(data, { ...items, sprint: 'backlog' }).map((item) => item.id)).toEqual(['d'])
    expect(overviewScope(road, { sprint: 'backlog' })).toMatchObject({ kind: 'Sprint', backlog: true })
    expect(overviewScope(road, { scopeKind: 'Sprint', sprint: 's2' }).parent?.id).toBe('m1')
    expect(overviewScope(road, { scopeKind: 'Milestone' }).selection).toBe('m1')
  })
})

