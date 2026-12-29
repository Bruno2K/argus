export const guideSteps = [
  'Add sample content',
  'Link to Reading List',
  'Find issue 12',
  'Open the shared page',
  'Resolve two edits',
  'Restore v1',
  'Shared page restored',
]
export const projectSteps = [
  'Capture idea',
  'Review proposal',
  'Reject proposal',
  'Revise scope',
  'Approve v2',
  'Find the new item',
]
export const issues = [
  { issue: 10, title: 'A new beginning', note: 'Start a new reading list.' },
  { issue: 11, title: 'The turning point', note: 'Compare this with the previous issue.' },
  { issue: 12, title: 'A change of course', note: 'Return here after reading issue 11.' },
]
export function filterIssues(search: string) {
  const term = search
    .trim()
    .toLowerCase()
    .replace(/^issue\s+/, '')
    .replace(/^#/, '')
  return issues.filter((i) => String(i.issue).includes(term) || i.title.toLowerCase().includes(term))
}
export const work = [
  { id: 'PL-01', title: 'Index document titles', state: 'Done', day: 8 },
  { id: 'PL-02', title: 'Add topic filters', state: 'In progress', day: 10 },
  { id: 'PL-03', title: 'Save reading position', state: 'Ready', day: 12 },
]
export const pages = [
  'Home',
  'Documents',
  'Newsletters',
  'Research',
  'Projects',
  'Reading Guide',
  'Roadmap review',
  'Settings',
  'Assistant',
  'Search',
] as const
export type Page = (typeof pages)[number]
export function pageFromHash(s: string): Page {
  return pages.find((p) => pathOf(p) === s.split('?')[0]) ?? 'Home'
}
export const pathOf = (p: Page) => '#/' + p.toLowerCase().replaceAll(' ', '-')
