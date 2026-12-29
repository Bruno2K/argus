import { Scope, Input, check } from '../library'
import { guard } from '../planning/portfolio'
import { digest } from '../password'
import { calendar, newest, validDay } from './editions'
import { act } from './handoff'
import { mark as setImportance, combine, currentWatch } from './watch'
import { randomUUID } from 'node:crypto'
import { eligible as agentEligible, platform, story, analyze } from './story'
import { fold } from './model'

// Each row is a retained observation, never an instruction or permission.
// Guardian permits personal RSS reading but restricts AI reuse, including metadata.
// Keep its stories in the owner's reader. Coverage reports still show checks.

const evidence = `o.id as observation,${platform} as platform,p.config->>'scope' as section,o.item,o.source,o.version as policy,o.run,o.observed,o.published,
  p.config->>'name' as publisher,p.config->>'topic' as topic,
  o.data->>'title' as title,o.data->>'url' as url,o.data->>'author' as author,
  o.data->>'modified' as modified,o.data->>'language' as language,
  o.data->>'category' as category,o.data->>'tags' as tags,
  o.matched,o.reason,o.published is null as undated,r.mode,
 coalesce(w.important,false) important,coalesce(w.version,0) "watchVersion",
 w.created "watchDate",w.reason "watchReason",w.observation "watchObservation"`
const origin = `join news_policies p using(workspace,source,version)
  join news_runs r on r.workspace=o.workspace and r.id=o.run
 left join (${currentWatch}) w on w.workspace=o.workspace and w.item=o.item`

async function citation(s: Scope, b: Input) {
  check(!b.version || b.edition, 'Version requires an edition ID.')
  const row = await s.one(
    `select ${evidence} from news_observations o ${origin}
    where o.workspace=$1 and o.id=$2 and ${agentEligible}`,
    b.observation
  )
  if (!b.edition) return row
  const edition = await s.one(
    `select id,issue,version,zone,to_char(day,'YYYY-MM-DD') as day
    from news_editions where workspace=$1 and id=$2 and $3=any(entries)`,
    b.edition,
    b.observation
  )
  guard(!b.version || b.version === edition.version, 'Edition version changed.')
  return { ...row, edition }
}

// Workspace writes and grant checks are serialized by access.client. Bind each
// continuation to the exact filters, grant, and generation of append-only records.
async function paging(s: Scope, op: string, b: Input, zone: string) {
  const { after, ...query } = b
  const state = await s.one(`select
   (select count(*) from news_editions where workspace=$1) issues,(select count(*) from news_watch where workspace=$1) marks,
   (select count(*) from news_observations where workspace=$1) observations,
   (select count(*) from news_runs where workspace=$1) runs,
   (select count(finished) from news_runs where workspace=$1) finished`)
  const token = digest(JSON.stringify([s.w, s.actor.client, op, query, zone, state]))
  const [hash, offset] = after?.split('.') ?? []
  guard(!after || hash === token, 'Stale page. Restart this query.')
  const limit = b.limit ?? 10,
    skip = Number(offset ?? 0)
  return async (sql: string, ...args: unknown[]) => {
    const rows = await s.rows(sql + ' limit ' + (limit + 1) + ' offset ' + skip, ...args)
    guard(!after || rows.length > 0, 'Page unavailable. Restart this query.')
    return {
      items: rows.slice(0, limit),
      next: rows.length > limit ? token + '.' + (skip + limit) : null,
    }
  }
}
const editions = `select e.*,max(version) over(partition by issue) as latest,
  min(created) over(partition by issue) as first_built
  from news_editions e where workspace=$1 and zone=$2 and day between $3::date and $4::date`
const coverage = `select r.id,r.source,r.version as policy,r.started,r.finished,r.mode,
 p.config->>'name' as publisher,p.config->>'topic' as topic,
 coalesce(r.summary->>'status','Pending') status,
 r.summary-'rows' as counts
 from news_runs r join news_policies p using(workspace,source,version)
 where r.workspace=$1 and r.started>=($3::date::timestamp at time zone $2)
 and r.started<(($4::date+1)::timestamp at time zone $2)
 and ($5::uuid is null or r.source=$5) and ($6::text is null or p.config->>'topic'=$6)
 order by r.started,r.id`
async function range(s: Scope, op: string, b: Input) {
  const cal = await calendar(s)
  const zone = b.zone ?? cal.zone
  const from = validDay(b.from),
    to = validDay(b.to)
  check(
    from >= '1900-01-01' &&
      to <= '9999-12-31' &&
      to >= from &&
      Date.parse(to) - Date.parse(from) <= 92 * 86400000,
    'Use an inclusive range of 1–93 days.'
  )
  if (zone !== cal.zone)
    await s.one('select 1 from news_editions where workspace=$1 and zone=$2 limit 1', zone)
  if (b.source) await s.one('select id from news_sources where workspace=$1 and id=$2', b.source)
  const page = await paging(s, op, b, zone)
  const dates = [zone, from, to]
  const days = await s.rows(
    `select to_char(d::date,'YYYY-MM-DD') as day from generate_series($3::date::timestamp,$4::date::timestamp,interval '1 day') d
   where not exists(select 1 from news_editions e where e.workspace=$1 and e.zone=$2 and e.day=d::date)`,
    ...dates
  )
  const summary = {
    from,
    to,
    zone,
    monitoringStarted: cal.started,
    missingEditionDays: days.map((d) => d.day),
    scope:
      'Retained metadata only. Publisher restrictions omit Guardian releases from agent results, including watch and citations. Edition totals include owner-only entries. Missing checks and finite feed windows cannot prove absence.',
  }
  if (op === 'newsletter_editions') {
    check(!(b.version && b.allVersions))
    return {
      ...summary,
      ...(await page(
        `with issues as (${editions})
      select e.id,e.issue,e.version,e.latest,e.created,e.zone,to_char(e.day,'YYYY-MM-DD') as day,
      (select count(distinct item)::int from news_observations where workspace=$1 and id=any(e.entries)) as total,
      (select count(distinct o.item)::int from news_observations o join news_policies p using(workspace,source,version)
        where o.workspace=$1 and o.id=any(e.entries) and not (${agentEligible})) as "restrictedItems",
      e.coverage from issues e where ($5::boolean or version=coalesce($6::int,latest)) order by day,version,id`,
        ...dates,
        !!b.allVersions,
        b.version ?? null
      )),
    }
  }
  const filters = [...dates, b.source ?? null, b.topic ?? null]
  if (op === 'newsletter_coverage') return { ...summary, ...(await page(coverage, ...filters)) }
  const selection = b.selection ?? 'edition'
  const frozen = selection === 'edition'
  check(frozen || (!b.edition && !b.version), 'Only frozen entries have edition versions.')
  if (b.edition) {
    const issue = await s.one(
      `select version from news_editions where workspace=$1 and zone=$2 and day between $3::date and $4::date and id=$5`,
      ...dates,
      b.edition
    )
    guard(!b.version || issue.version === b.version, 'Incorrect edition version.')
  }
  const condition: Record<string, string> = {
    edition: 'e.id is not null and o.id=any(e.entries)',
    window: 'o.published is not null',
    matched: 'o.matched and o.published is not null',
    excluded: 'not o.matched',
    undated: 'o.published is null',
    late: 'o.observed>e.first_built',
    history: 'true',
  }
  const pick =
    frozen || selection === 'history' ? 'select * from news_observations where workspace=$1' : newest
  const result = await page(
    `with issues as (${editions}), pick as (${pick})
   select ${evidence},e.id as edition,e.issue,e.version as "editionVersion",
    to_char((coalesce(o.published,o.observed) at time zone $2)::date,'YYYY-MM-DD') as day,
    coalesce(o.id=any(e.entries),false) as included,
    o.observed>e.first_built as late,
    (o.observed at time zone $2)::date>(o.published at time zone $2)::date as "afterDay"
   from pick o ${origin}
   left join issues e on e.workspace=o.workspace and (o.published at time zone $2)::date=e.day
     and (case when $7::uuid is not null then e.id=$7 else e.version=coalesce($8::int,e.latest) end)
   where o.workspace=$1 and ${agentEligible} and (coalesce(o.published,o.observed) at time zone $2)::date between $3::date and $4::date
    and (${condition[selection]}) and ($5::uuid is null or o.source=$5)
    and ($6::text is null or p.config->>'topic'=$6)
    and ($9::int is null or o.version=$9)
    and ($10='' or case when $11 then strpos(o.search_text,$10)>0 else to_tsvector('simple',o.search_text) @@ plainto_tsquery('simple',$10) end)
   order by coalesce(o.published,o.observed),o.item,o.source,o.observed,o.id`,
    ...filters,
    b.edition ?? null,
    b.version ?? null,
    b.policy ?? null,
    fold(b.q ?? ''),
    !!b.exact
  )
  return { ...summary, selection, unit: 'observation', ...result }
}
export async function newsWork(s: Scope, op: string, b: Input, planning = false) {
  if (op === 'newsletter_story') return story(s, b, planning)
  if (op === 'newsletter_analyze') return analyze(s, b)
  if (['newsletter_mark', 'newsletter_file', 'newsletter_idea'].includes(op)) {
    for (const ref of b.sources ?? [b])
      await s.one(
        `select 1 from news_observations o join news_policies p using(workspace,source,version) where o.workspace=$1 and o.id=$2 and ${agentEligible}`,
        ref.observation
      )
  }
  if (op === 'newsletter_mark') return setImportance(s, b)
  if (op === 'newsletter_idea') return combine(s, { ...b, requestId: randomUUID() })
  if (op === 'newsletter_watch') {
    const { after, snapshot, ...query } = b
    const total = await s.one('select count(*) from news_watch where workspace=$1')
    const stamp = digest(JSON.stringify([s.w, s.actor.client, query, total]))
    guard(!after || snapshot === stamp, 'Watchlist changed. Start again.')
    const limit = b.limit ?? 15
    const rows = await s.rows(
      `select ${evidence},w.actor from news_observations o ${origin}
      where o.workspace=$1 and ${agentEligible} and w.important and o.id=w.observation and ($2::uuid is null or o.id>$2)
      and ($3::uuid is null or o.source=$3) and ($4::text is null or p.config->>'topic'=$4)
      and ($5='' or strpos(o.search_text,$5)>0 or strpos(lower(w.reason),lower($6))>0)
      order by o.id limit $7`,
      after ?? null,
      b.source ?? null,
      b.topic ?? null,
      fold(b.q ?? ''),
      b.q ?? '',
      limit + 1
    )
    return {
      items: rows.slice(0, limit),
      snapshot: stamp,
      next: rows.length > limit ? rows[limit - 1].observation : null,
    }
  }
  if (op === 'newsletter_cite') return citation(s, b)
  if (op !== 'newsletter_file') return range(s, op, b)
  check((b.action === 'idea') === !!b.note, 'Provide a note only for idea capture.')
  const row = await s.one(
    'select item,provider,source from news_observations where workspace=$1 and id=$2',
    b.observation
  )
  const current = await s.one(
    'select id from news_observations where workspace=$1 and source=$2 and provider=$3 order by observed desc,id desc limit 1',
    row.source,
    row.provider
  )
  guard(current.id === b.observation, 'Read the current release before filing.')
  const { document } = await act(s, { ...b, id: b.observation })
  const mark = await s.one(
    `select evidence,idea,research from news_marks where workspace=$1 and item=$2`,
    row.item
  )
  const rev = await s.one(
    "select body#>>'{content,0,attrs,id}' as anchor from revisions where workspace=$1 and document=$2 and version=1",
    document
  )
  return {
    document,
    version: 1,
    anchor: rev.anchor,
    evidence: mark.evidence,
    idea: b.action === 'idea' ? mark.idea : undefined,
    research: b.action === 'research' ? mark.research : undefined,
  }
}
