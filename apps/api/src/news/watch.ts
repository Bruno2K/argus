import { z } from 'zod'
import { check, Scope, Input } from '../library'
import { key, short, parse, portfolio, guard, unique } from '../planning/portfolio'
import { digest } from '../password'
import { act } from './handoff'

export const currentWatch = `select distinct on(item) * from news_watch where workspace=$1 order by item,version desc`
const ref = z.strictObject({ observation: key, watchVersion: z.number().int().nonnegative().optional() })
const reason = z.string().trim().max(360)
const decision = z.strictObject({
  observation: key,
  base: z.number().int().nonnegative(),
  important: z.boolean(),
  reason: reason.optional(),
})
const batch = z.strictObject({
  requestId: key,
  title: short,
  note: z.string().trim().max(2000).optional(),
  sources: z.array(ref).min(1).max(12),
})
function clean(b: Input) {
  check(!/argus4_[a-f0-9]{64}|\\u0000/i.test(JSON.stringify(b)), 'Remove credentials or invalid text.')
}
export async function mark(s: Scope, b: Input) {
  clean(b)
  const x = parse(decision, b)
  const { item } = await s.one(
    'select item from news_observations where workspace=$1 and id=$2',
    x.observation
  )
  const prior = (
    await s.rows(
      'select * from news_watch where workspace=$1 and item=$2 order by version desc limit 1',
      item
    )
  )[0]
  const text = x.important ? (x.reason ?? '') : ''
  if (
    (prior?.important ?? false) === x.important &&
    (!x.important || (prior.observation === x.observation && prior.reason === text))
  )
    return { important: x.important, version: prior?.version ?? 0 }
  guard(x.base === (prior?.version ?? 0), 'Watchlist changed. Refresh before editing.')
  return s.one(
    `insert into news_watch(workspace,item,observation,version,important,reason,actor)
  values($1,$2,$3,$4,$5,$6,$7) returning important,version`,
    item,
    x.observation,
    x.base + 1,
    x.important,
    text,
    s.actor.name
  )
}
export async function combine(s: Scope, b: Input) {
  clean(b)
  const x = parse(batch, b)
  const fingerprint = digest(JSON.stringify([s.actor.client ?? 'owner', x]))
  const old = (
    await s.rows(
      'select idea,fingerprint from news_ideas where workspace=$1 and request=$2',
      x.requestId
    )
  )[0]
  if (old) {
    guard(old.fingerprint === fingerprint)
    return { id: old.idea }
  }
  guard(
    !(
      await s.rows(
        'select 1 from current_ideas where workspace=$1 and lower(trim(title))=lower($2)',
        x.title
      )
    ).length,
    'An idea with that title already exists.'
  )
  const sources = [],
    pins = [],
    lines = []
  for (const ref of x.sources) {
    const row = await s.one(
      `select o.item,o.data,p.config->>'name' as name,w.version,w.important,w.observation
    from news_observations o join news_policies p using(workspace,source,version)
    left join (${currentWatch}) w on w.workspace=o.workspace and w.item=o.item
    where o.workspace=$1 and o.id=$2`,
      ref.observation
    )
    guard(
      ref.watchVersion === undefined || (row.version ?? 0) === ref.watchVersion,
      'A Watchlist entry changed. Refresh before continuing.'
    )
    check(row.data.url, 'A selected story has no original URL.')
    const { document } = await act(s, { id: ref.observation, action: 'reference' })
    const r = await s.one(
      "select body#>>'{content,0,attrs,id}' as anchor from revisions where workspace=$1 and document=$2 and version=1",
      document
    )
    pins.push({ document, version: 1, anchor: r.anchor })
    sources.push({ ...ref, item: row.item, document })
    lines.push(
      row.name +
        ' · ' +
        (row.data.published ?? 'Undated') +
        ' · ' +
        (row.data.title || 'Untitled') +
        ' · ' +
        row.data.url +
        ' · Observation ' +
        ref.observation
    )
  }
  check(unique(sources.map((x) => x.item)), 'Select distinct releases.')
  const idea = await portfolio(s, 'idea', {
    title: x.title,
    note: [x.note, ...lines].filter(Boolean).join('\n\n'),
    pins,
  })
  await s.rows(
    'insert into news_ideas(workspace,request,fingerprint,actor,idea,sources) values($1,$2,$3,$4,$5,$6)',
    x.requestId,
    fingerprint,
    s.actor.name,
    idea.id,
    JSON.stringify(sources)
  )
  return { id: idea.id }
}
