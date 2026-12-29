import { fold } from './model'

type Origin = {
  item: string
  source: string
  id: string
  reason: string
  published: string
  topic: string
  data: { title: string; category: string; tags: string }
}
type Size = 'High' | 'Normal' | 'Brief'
type Signal = [RegExp, string, number]

// One impact signal per origin. Do not reward keyword repetition, rich media or engagement.
const signals: Signal[] = [
  [
    /\b(security|vulnerabilit(?:y|ies)|cve-\d+|critical patch|zero[ -]day|seguranca|vulnerabilidade|correcao critica)\b/,
    'Security',
    5,
  ],
  [
    /\b(breaking changes?|deprecat(?:ed|ion|ing)|end of (?:support|life)|descontinuacao|fim do suporte|outage|indisponibilidade)\b/,
    'Service or compatibility change',
    5,
  ],
  [
    /\b(hiring|jobs?|careers?|skills?|training|certification|carreira|vagas?|contratacao|capacitacao|certificacao)\b/,
    'Work or learning',
    4,
  ],
  [
    /\b(releases?|released|launch(?:es|ed)?|generally available|general availability|now available|changelog|lancamento|lanca|ja disponivel|atualizacao)\b/,
    'Product release',
    3,
  ],
  [
    /\b(developers?|sdk|api|open source|programming|programacao|desenvolvedores?|database|banco de dados|typescript|postgresql)\b/,
    'Developer tools',
    2,
  ],
  [
    /\b(inflacao|selic|juros|inflation|interest rates?|regulation|regulamentacao)\b/,
    'Economy or regulation',
    2,
  ],
]
function assess(x: Origin, now: number, topic?: string) {
  const title = fold(x.data.title || '')
  const metadata = fold([x.data.category, x.data.tags].join(' '))
  const inTitle = signals.find(([pattern]) => pattern.test(title))
  const signal = inTitle || signals.find(([pattern]) => pattern.test(metadata))
  const [kind, field, rule] = x.reason.split(' · ')
  const matched = kind === 'Matched' && !!rule
  const followed = x.reason === 'All releases'
  const age = Math.max(0, now - Date.parse(x.published)) / 3600000
  const fresh = age < 12 ? 3 : age < 36 ? 2 : age < 72 ? 1 : age < 120 ? 0 : -2
  const interest = matched ? (field === 'title' ? 3 : 2) : followed ? 2 : 0
  const impact = signal ? signal[2] - (inTitle ? 0 : 1) : 0
  const selected = !!topic && topic === x.topic
  const score = interest + fresh + impact + Number(selected)
  const term = matched ? fold(rule.replace(/^[a-z]+[:=~]/i, '')) : ''
  const reasons = [
    matched ? 'Source rule · ' + field + ' · ' + rule : followed ? 'Following all releases' : '',
    selected ? 'Selected topic · ' + topic : '',
    signal
      ? signal[1] + (inTitle ? ' in title' : ' in categories or tags')
      : 'No specific impact signal',
    age < 1
      ? 'Under an hour old'
      : age < 24
        ? Math.floor(age) + 'h old'
        : Math.floor(age / 24) + 'd old',
  ].filter(Boolean)
  return { x, score, term, reasons, qualifies: !!title && impact >= 2 && score >= 8 && age < 72 }
}

const compareId = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)
function priority(a: ReturnType<typeof assess>, b: ReturnType<typeof assess>) {
  return (
    b.score - a.score ||
    Date.parse(b.x.published) - Date.parse(a.x.published) ||
    compareId(a.x.item, b.x.item) ||
    compareId(a.x.id, b.x.id)
  )
}

// SQL already groups the filtered origins by canonical item. Use the strongest
// single origin and retain every citation, without summing syndicated coverage.
export function editorialPage(
  groups: Origin[][],
  at: Date,
  order: 'relevance' | 'newest',
  page: number,
  topic?: string
) {
  let ranked = groups
    .map((rows) => {
      const best = rows.map((x) => assess(x, at.getTime(), topic)).sort(priority)[0]
      return { ...best, rows, size: (best.score >= 5 ? 'Normal' : 'Brief') as Size }
    })
    .sort(priority)
  const sources = new Set<string>(),
    terms = new Set<string>()
  for (const entry of ranked) {
    if (!entry.qualifies) continue
    if (sources.size >= 2 || sources.has(entry.x.source) || (entry.term && terms.has(entry.term))) {
      entry.reasons.push('Feature space reserved for a mix of sources and rules')
      continue
    }
    entry.size = 'High'
    sources.add(entry.x.source)
    if (entry.term) terms.add(entry.term)
  }
  if (order === 'newest') {
    ranked.sort(
      (a, b) => Date.parse(b.x.published) - Date.parse(a.x.published) || compareId(a.x.item, b.x.item)
    )
  } else {
    // Separate the two leads with up to four medium stories, never promote a filler.
    const features = ranked.filter((x) => x.size === 'High')
    const rest = ranked.filter((x) => x.size !== 'High')
    if (features[0]) rest.unshift(features[0])
    if (features[1])
      rest.splice(Math.min(5, 1 + ranked.filter((x) => x.size === 'Normal').length), 0, features[1])
    ranked = rest
  }
  return ranked
    .slice((page - 1) * 12, page * 12)
    .map(({ x, rows, size, reasons }) => [
      { ...x, editorial: { size, reasons } },
      ...rows.filter((o) => o.id !== x.id),
    ])
}
