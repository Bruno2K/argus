import { rows, type Dataset, type Filters, type Roadmap } from '../../../api/src/planning/model'

export function planningRows(
  data: Pick<Dataset, 'projects' | 'roadmaps' | 'events'>,
  filters: Filters
) {
  const records = rows(data, filters)
  if (!filters.milestone || !['Sprints', 'Items'].includes(filters.level)) return records

  const road = filters.road
    ? data.roadmaps.find((edition) => edition.id === filters.road && edition.project === filters.project)
    : data.roadmaps.find((edition) => edition.project === filters.project)
  const sprints = new Set(
    road?.scope.sprints.filter((sprint) => sprint.milestone === filters.milestone).map((sprint) => sprint.id)
  )
  return records.filter((record) => sprints.has(record.item?.sprint ?? record.id))
}

export function overviewScope(road: Roadmap | undefined, filters: Filters) {
  const kind = filters.scopeKind === 'Milestone'
    ? 'Milestone'
    : filters.scopeKind === 'Sprint' || (!filters.scopeKind && filters.sprint)
      ? 'Sprint'
      : 'Roadmap'
  const milestones = road?.scope.milestones ?? []
  const sprints = road?.scope.sprints ?? []
  const milestone = kind === 'Milestone'
    ? milestones.find((entry) => entry.id === filters.milestone) ?? milestones[0]
    : undefined
  const sprint = kind === 'Sprint' && filters.sprint !== 'backlog'
    ? sprints.find((entry) => entry.id === filters.sprint) ?? sprints[0]
    : undefined
  const backlog = kind === 'Sprint' && filters.sprint === 'backlog'
  const selection = milestone?.id ?? sprint?.id ?? (backlog ? 'backlog' : '')
  const parent = sprint ? milestones.find(({ id }) => id === sprint.milestone) : undefined
  return { kind, milestone, sprint, backlog, selection, parent }
}

