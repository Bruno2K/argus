export type Policy = {
  name: string
  home: string
  kind: 'Feed' | 'Podcast' | 'YouTube' | 'Manual' | 'Candidate' | 'Research' | 'Email' | 'X'
  scope: string
  endpoint: string
  terms: string
  access: boolean
  thumbnails?: boolean
  pagePreviews?: boolean
  previewImageOrigin?: string
  excerpt: boolean
  zone: string
  topic: string
  rapid?: boolean
  minutes: number
  mode: 'ALL' | 'MATCH'
  include: string
  exclude: string
  cap: number
  playlist: boolean
  adapter: number
}
export type Release = {
  provider: string
  url: string
  title: string
  description: string
  published: string | null
  modified: string | null
  author: string
  category: string
  language: string
  tags: string
  section: string
  thumbnail?: { url: string; credit: string }
  media: string
}
export const defaults: Policy = {
  name: '',
  home: '',
  kind: 'Manual',
  scope: 'Publisher',
  endpoint: '',
  terms: '',
  access: false,
  excerpt: false,
  zone: 'America/Sao_Paulo',
  topic: 'Technology',
  minutes: 30,
  mode: 'MATCH',
  include: '',
  exclude: '',
  cap: 0,
  playlist: false,
  adapter: 1,
}
export const pictureFeed = 'https://www.theguardian.com/world/rss'
export const auto = (c: Policy) => ['YouTube', 'Feed', 'Podcast'].includes(c.kind)
export const fold = (s: string) =>
  s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim()
export const fieldNames = [
  'category',
  'section',
  'tags',
  'language',
  'title',
  'author',
  'description',
] as const
export function decide(c: Policy, m: Release) {
  if (c.kind === 'Research') return { matched: false, reason: 'Research only · unreviewed preprint' }
  const match = (rules: string) => {
    for (const raw of rules
      .split(/[,;\n]/)
      .map((x) => x.trim())
      .filter(Boolean)) {
      const [, field, operator, term] =
        /^(?:(category|section|tags|language|title|author|description)\s*([:=~]))?(.+)$/i.exec(raw)!
      const needle = fold(term)
      if (!needle) continue
      const keys = field ? [field.toLowerCase() as (typeof fieldNames)[number]] : fieldNames
      for (const k of keys) {
        for (const word of (m[k] || '').split('|')) {
          const value = fold(word)
          if (!value) continue
          if (
            operator === '='
              ? value === needle
              : operator === '~'
                ? value.includes(needle)
                : new RegExp(
                    '(?:^|[^\\p{L}\\p{N}])' +
                      needle.replace(/[.*+?^$(){}|[\]\\]/g, '\\$&') +
                      '(?=$|[^\\p{L}\\p{N}])',
                    'u'
                  ).test(value)
          )
            return k + ' · ' + raw
        }
      }
    }
    return ''
  }
  const veto = match(c.exclude)
  if (veto) return { matched: false, reason: 'Excluded · ' + veto }
  if (c.mode === 'ALL') return { matched: true, reason: 'All releases' }
  const hit = match(c.include)
  return {
    matched: !!hit,
    reason: hit ? 'Matched · ' + hit : c.include.trim() ? 'No matching rule' : 'No include rules',
  }
}
export function dayAt(date: Date, zone: string) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)
  return ['year', 'month', 'day'].map((k) => parts.find((p) => p.type === k)!.value).join('-')
}
export const shift = (day: string, offset: number) =>
  new Date(Date.parse(day + 'T12:00:00Z') + offset * 86400000).toISOString().slice(0, 10)
