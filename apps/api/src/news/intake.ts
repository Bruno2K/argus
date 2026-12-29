import { randomUUID } from 'node:crypto'
import { Pool } from 'pg'
import { Scope, Actor, scoped, Input, check, uuid } from '../library'
import { guard } from '../planning/portfolio'
import { digest } from '../password'
import { source, manual } from './registry'
import { decide, fold, Release, Policy } from './model'
import { receive, reconcile } from './adapters'
import { FeedError, failure } from './transport'

type Mode = 'Scheduled' | 'Refresh' | 'Catch up' | 'Playlist' | 'Manual'
export type Batch = {
  rows: Release[]
  fetched: number
  invalid: number
  code: number
  next: Input
  truncated: boolean
  bytes: number
  requests: number
}
export async function claim(s: Scope, id: string, mode: Mode) {
  const src = await source(s, id)
  const manualEntry = mode === 'Manual'
  check(
    manualEntry
      ? !['Removed', 'Paused'].includes(src.status)
      : ['Checking', 'Active'].includes(src.status),
    'Source unavailable. Check its settings.'
  )
  if (mode === 'Playlist')
    check(src.config.playlist && src.config.cap >= 2 && src.config.kind === 'YouTube')
  guard(!src.lease || src.expires <= new Date(), 'Already collecting.')
  if (src.lease)
    await s.rows(
      'update news_runs set finished=now(),summary=$3 where workspace=$1 and id=$2 and finished is null',
      src.lease,
      { status: 'Interrupted', detail: 'Lease expired · retry from last committed cursor' }
    )
  if (mode === 'Scheduled') guard(src.due && src.due <= new Date())
  if (!manualEntry && mode !== 'Scheduled') {
    guard(
      !src.failures || !src.due || src.due <= new Date(),
      'Retry scheduled. Wait for the backoff to end.'
    )
    const recent = await s.rows(
      "select 1 from news_runs where workspace=$1 and source=$2 and mode<>'Manual' and started>now()-interval '1 minute'",
      id
    )
    guard(!recent.length, 'Wait a minute between requests.')
  }
  const run = randomUUID()
  await s.rows(
    "update news_sources set lease=$3,expires=now()+interval '2 minutes' where workspace=$1 and id=$2",
    id,
    run
  )
  await s.rows(
    'insert into news_runs(workspace,id,source,version,mode) values($1,$2,$3,$4,$5)',
    run,
    id,
    src.version,
    mode
  )
  return { ...src, run, mode } as Input
}
export async function persist(s: Scope, job: Input, batch?: Batch, error?: unknown) {
  const locked = await source(s, job.id)
  guard(locked.lease === job.run && locked.version === job.version)
  const c: Policy = job.config
  const isManual = job.mode === 'Manual'
  const cursor = job.cursor_data
  const isFeed = !isManual && job.mode !== 'Playlist'
  const at = new Date()
  const dates =
    batch?.rows
      .map((m) => m.published)
      .filter(Boolean)
      .sort() ?? []
  const summary: Input = {
    status: 'Unavailable',
    fetched: batch?.fetched ?? 0,
    normalized: batch?.rows.length ?? 0,
    invalid: batch?.invalid ?? 0,
    deduped: 0,
    matched: 0,
    excluded: 0,
    undated: 0,
    changed: 0,
    added: 0,
    requests: batch?.requests ?? (isManual ? 0 : 1),
    bytes: batch?.bytes ?? 0,
    oldest: dates[0] ?? null,
    newest: dates.at(-1) ?? null,
    checked: at.toISOString(),
    rows: [],
    mode: job.mode,
    version: job.version,
    code: batch?.code,
    previous: cursor.checked ?? null,
  }
  let status = job.status,
    failures = job.failures,
    due = job.due,
    next = cursor
  if (batch) {
    const seen = new Set<string>()
    for (const m of batch.rows) {
      if (seen.has(m.provider)) {
        summary.deduped++
        continue
      }
      seen.add(m.provider)
      const old = (
        await s.rows(
          `select o.id,item,data=$4::jsonb as same,matched,reason,version,(p.config-'minutes'-'rapid')=($5::jsonb-'minutes'-'rapid') as equivalent from news_observations o join news_policies p using(workspace,source,version) where workspace=$1 and source=$2 and provider=$3 order by observed desc,o.id desc limit 1`,
          job.id,
          m.provider,
          m,
          c
        )
      )[0]
      let item = old?.item
      if (!item) {
        const identity = digest(m.url ? 'url:' + m.url : 'source:' + job.id + ':' + m.provider)
        // A stable provider ID wins over an updated permalink. URLs are only
        // merged across sources, never two unrelated GUIDs on the same feed.
        const found = (
          await s.rows(
            `select item,source,provider from news_observations where workspace=$1 and data->>'url'=$2 and $2<>'' order by observed asc limit 1`,
            m.url
          )
        )[0]
        const conflict =
          found &&
          (
            await s.rows(
              'select 1 from news_observations where workspace=$1 and item=$2 and source=$3 and provider<>$4',
              found.item,
              job.id,
              m.provider
            )
          ).length
        item =
          found && !conflict
            ? found.item
            : (
                await s.one(
                  'insert into news_items(workspace,identity_key) values($1,$2) returning id',
                  conflict ? digest(identity + job.id + m.provider) : identity
                )
              ).id
      }
      const { matched, reason } = decide(c, m)
      if (!m.published) summary.undated++
      let observation = old?.id
      if (old?.same && (old.version === job.version || old.equivalent)) summary.deduped++
      else {
        const indexed = fold(
          [
            m.title,
            m.description,
            m.category,
            m.language,
            m.author,
            m.tags,
            m.section,
            m.published,
            c.name,
            c.topic,
          ].join(' ')
        )
        observation = (
          await s.one(
            `insert into news_observations(workspace,source,version,provider,item,run,published,data,matched,reason,search_text)
      values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) returning id`,
            job.id,
            job.version,
            m.provider,
            item,
            job.run,
            m.published,
            m,
            matched,
            reason,
            indexed
          )
        ).id
        if (old) summary.changed++
        else summary.added++
      }
      if (matched) summary.matched++
      else summary.excluded++
      summary.rows.push(observation)
    }
    const expired =
      cursor.checked && at.getTime() - Date.parse(cursor.checked) > c.minutes * 120000 + 300000
    const lostWindow = cursor.newest && summary.oldest && summary.oldest > cursor.newest
    const truncated = batch.truncated || !!batch.invalid
    const gap = isFeed && (lostWindow || expired)
    summary.status = truncated
      ? 'Partial'
      : gap
        ? 'Gap'
        : batch.code === 304
          ? 'Unchanged'
          : !batch.fetched
            ? 'No data'
            : summary.undated
              ? 'Partial'
              : !summary.matched
                ? 'No matches'
                : 'Healthy'
    summary.detail = [
      truncated ? 'Truncated or invalid rows' : '',
      gap ? 'Missed interval or no overlap' : '',
      summary.undated ? 'Dates unavailable' : '',
      isManual
        ? 'Owner supplied'
        : isFeed
          ? 'Latest feed window only'
          : batch.next.page
            ? 'More playlist pages available'
            : 'Bounded playlist window',
    ]
      .filter(Boolean)
      .join(' · ')
    if (isFeed) {
      if (job.status === 'Checking' && !batch.rows.length)
        throw new FeedError('Validation returned no usable releases')
      status = 'Active'
      failures = 0
      due = new Date(+at + c.minutes * 60000 + Math.random() * 30000)
      next = {
        ...batch.next,
        page: cursor.page,
        checked: summary.checked,
        newest: summary.newest || cursor.newest,
        oldest: summary.oldest || cursor.oldest,
      }
    } else if (!isManual) next = batch.next
  } else {
    summary.detail = failure(error)
    summary.status = summary.detail === 'HTTP 429' ? 'Rate limited' : 'Unavailable'
    if (isFeed && job.status === 'Checking') {
      status = 'Setup needed'
      due = null
    } else {
      failures++
      const delay = Math.max(
        error instanceof FeedError ? error.delay : 0,
        Math.min(21600, 60 * 2 ** Math.min(failures, 9))
      )
      due = new Date(+at + delay * 1000 + Math.random() * 15000)
    }
  }
  summary.replayed = summary.normalized - summary.added - summary.changed
  summary.cursorAdvanced = !!batch && !isManual
  summary.hasNextPage = !!next.page
  summary.conditional = !!(cursor.etag || cursor.modified) && job.mode !== 'Catch up'
  const { rows, ...small } = summary
  await s.rows(
    'update news_runs set finished=now(),summary=$3 where workspace=$1 and id=$2',
    job.run,
    summary
  )
  await s.rows(
    `update news_sources set lease=null,expires=null,status=$3,cursor_data=$4,failures=$5,due=$6,
 last_result=case when $7 then last_result else $8 end where workspace=$1 and id=$2`,
    job.id,
    status,
    next,
    failures,
    due,
    isManual && !!c.endpoint,
    small
  )
  return small
}
export async function capture(s: Scope, b: Input) {
  const job = await claim(s, b.source, 'Manual')
  const data = manual(job.config, b.data)
  if (b.observation) {
    const old = await s.one(
      `select o.provider,r.mode from news_observations o join news_runs r on r.id=o.run
   where o.workspace=$1 and o.id=$2 and o.source=$3 and not exists(select 1 from news_observations n where n.workspace=$1 and n.source=o.source and n.provider=o.provider and n.observed>o.observed)`,
      uuid(b.observation),
      job.id
    )
    check(old.mode === 'Manual')
    data.provider = old.provider
  } else data.provider = digest('manual:' + data.url)
  return persist(s, job, {
    rows: [data],
    fetched: 1,
    invalid: 0,
    truncated: false,
    next: {},
    code: 0,
    requests: 0,
    bytes: 0,
  })
}
export async function collect(pool: Pool, actor: Actor, id: string, mode: Mode) {
  const job = await scoped(pool, actor, true, (s) => claim(s, id, mode))
  const execute = async () => {
    try {
      const batch =
        mode === 'Playlist'
          ? await reconcile(job.config, job.cursor_data)
          : await receive(job.config, mode === 'Catch up' ? {} : job.cursor_data)
      return await scoped(pool, actor, true, (s) => persist(s, job, batch))
    } catch (e) {
      return scoped(pool, actor, true, (s) => persist(s, job, undefined, e))
    }
  }
  if (mode === 'Scheduled') return execute()
  void execute().catch(() => console.warn('Newsletter lease pending recovery'))
  return { started: job.run }
}
