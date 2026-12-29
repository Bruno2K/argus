import { Pool } from 'pg'
import { z } from 'zod'
import { Actor, Scope, Input, scoped, check, uuid } from '../library'
import { parse, key } from '../planning/portfolio'
import { act } from './handoff'
import { currentWatch, mark, combine } from './watch'
import { calendar, buildDay, latestOrigins, newest, validDay } from './editions'
import { platform, story, analyze } from './story'
import { shift, fold, dayAt } from './model'
import { editorialPage } from './editorial'
import { zone, saveSource, preview } from './registry'
import { capture, collect } from './intake'
import { photoSource, photo, publisherPreviewAllowed } from './thumbnails'
import { meters } from './transport'

export async function desk(s: Scope) {
  const settings = await calendar(s)
  const sources =
    await s.rows(`select id,starter,config,version,status,due,failures,last_result,expires>now() as busy,
 coalesce(cursor_data->>'page','')<>'' as more,created,
 status='Active' and due < now()-interval '5 minutes' as stale from news_sources where workspace=$1 order by config->>'name'`)
  const editions =
    await s.rows(`select e.id,e.issue,e.zone,to_char(e.day,'YYYY-MM-DD') as day,e.version,e.created,
 (select count(distinct item)::int from news_observations where workspace=$1 and id=any(e.entries)) as total,
 p.item as position from news_editions e left join news_positions p on p.workspace=$1 and p.edition=e.id where e.workspace=$1 order by e.day desc,e.version desc`)
  const runs =
    await s.rows(`select r.id,r.source,r.version,p.config->>'name' as name,r.mode,r.started,r.finished,r.summary-'rows' as result from news_runs r
 join news_policies p using(workspace,source,version) where r.workspace=$1 order by started desc limit 80`)
  const tags = (
    await s.rows(
      `select distinct trim(t) as tag from news_observations o cross join lateral regexp_split_to_table(concat_ws('|',o.data->>'tags',o.data->>'category'),'[,|]') t where o.workspace=$1 and trim(t)<>'' order by tag limit 500`
    )
  ).map((x) => x.tag)
  const clock = await s.one(
    'select now() as "asOf",max(observed) as arrival from news_observations where workspace=$1'
  )
  return { clock, settings, sources, editions, runs, tags, network: { ...meters } }
}
const filters = z.strictObject({
  view: z.enum([
    'edition',
    'latest',
    'story',
    'all',
    'saved',
    'undated',
    'excluded',
    'run',
    'research',
    'history',
    'watch',
  ]),
  id: key.optional(),
  source: key.optional(),
  topic: z.string().max(100).optional(),
  q: z.string().max(180).default(''),
  exact: z.boolean().default(false),
  day: z.string().optional(),
  platform: z.string().max(50).optional(),
  tag: z.string().max(500).optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  state: z.enum(['Unread', 'Read', 'Watched', 'Skipped']).optional(),
  saved: z.boolean().optional(),
  important: z.boolean().optional(),
  order: z.enum(['relevance', 'newest']).optional(),
  asOf: z.iso.datetime().optional(),
  page: z.coerce.number().int().positive().max(100000).default(1),
})
export async function browse(s: Scope, b: Input) {
  const f = parse(filters, b),
    v = f.view,
    cal = await calendar(s)
  check(v === 'latest' || (!f.order && !f.asOf), 'Editorial order is available on Latest only.')
  const editorial = v === 'latest' && !!f.order
  const at = f.asOf ? new Date(f.asOf) : new Date()
  check(at.getTime() <= Date.now() + 1000, 'Invalid reader time.')
  const edition =
    v === 'edition'
      ? await s.one(
          "select entries,coverage,zone,to_char(day,'YYYY-MM-DD') as day from news_editions where workspace=$1 and id=$2",
          uuid(f.id)
        )
      : null
  const from = f.from ? validDay(f.from) : null,
    to = f.to ? validDay(f.to) : null
  check(!from || !to || from <= to, 'Choose a valid publication range.')
  if (v === 'story') uuid(f.id)
  const pending = edition
    ? (
        await s.one(
          `with latest as (${newest})
    select array(select id from latest where matched and (published at time zone $2)::date=$3::date order by published,item,source,id) <> $4::uuid[] as changed`,
          edition.zone,
          edition.day,
          edition.entries
        )
      ).changed
    : false
  const run =
    v === 'run'
      ? await s.one('select summary from news_runs where workspace=$1 and id=$2', uuid(f.id))
      : null
  const ids = edition?.entries ?? run?.summary.rows ?? []
  const history = v === 'history'
  const subset =
    edition || run
      ? 'select * from news_observations where workspace=$1 and id=any($2::uuid[])'
      : history
        ? 'select * from news_observations where workspace=$1 and item=$3'
        : v === 'story'
          ? 'select * from news_observations where workspace=$1 and id=$3'
          : v === 'watch'
            ? 'select o.* from news_observations o join watching w on w.workspace=o.workspace and w.observation=o.id and w.important where o.workspace=$1'
            : latestOrigins(editorial)
  // For the optional Latest variants, page only after comparing all matching
  // canonical groups in the seven-day window. Every other view pages in SQL.
  const query = `with watching as (${currentWatch}), pick as (${subset}), details as (
 select o.id,o.source,o.version,o.item,o.observed,o.published,(o.data-'provider'-'thumbnail') as data, o.data#>>'{thumbnail,credit}' as credit, (${publisherPreviewAllowed}) as "publisherPreview",o.matched,o.reason,
 ${platform} as platform,p.config->>'scope' as section,p.config->>'name' as name,p.config->>'topic' as topic,r.mode,coalesce(m.state,'Unread') as state,coalesce(m.saved,false) saved,
 coalesce(w.important,false) important,coalesce(w.version,0) as "watchVersion",w.reason as "watchReason",w.created as "watchDate",w.observation as "watchObservation",
 (select jsonb_agg(i.id) from news_ideas ni join ideas i on i.workspace=ni.workspace and i.id=ni.idea where ni.workspace=$1 and ni.sources @> jsonb_build_array(jsonb_build_object('item',o.item))) as "linkedIdeas",
 m.document,m.idea,m.research,m.evidence
 from pick o join news_policies p using(workspace,source,version) join news_runs r on r.id=o.run
 join news_sources n on n.workspace=o.workspace and n.id=o.source
 left join watching w on w.workspace=o.workspace and w.item=o.item
 left join news_marks m on m.workspace=o.workspace and m.item=o.item
 where ($2::uuid[] is not null) and ($3::uuid is null or $4<>'history' or o.item=$3)
 and ($4<>'saved' or m.saved) and ($4<>'research' or m.research is not null) and ($4<>'undated' or o.published is null)
 and ($4<>'excluded' or not o.matched)
 and ($4<>'latest' or (o.matched and o.published>=($12::date::timestamp at time zone $8) and o.published<=${editorial ? '$20::timestamptz' : 'now()'}))
 and ($13::date is null or o.published>=($13::date::timestamp at time zone $8))
 and ($14::date is null or o.published<(($14::date+1)::timestamp at time zone $8))
 and ($15::text is null or ${platform}=$15)
 and ($16::text is null or exists(select 1 from regexp_split_to_table(concat_ws('|',o.data->>'tags',o.data->>'category'),'[,|]') t where trim(t)=$16))
 and ($17::text is null or coalesce(m.state,'Unread')=$17)
 and (not $18 or m.saved) and (not $19 or w.important)
 and ($5::uuid is null or o.source=$5) and ($6::text is null or p.config->>'topic'=$6)
 and ($7::date is null or (o.published at time zone $8)::date=$7)
 and ($9='' or ($4='watch' and strpos(lower(w.reason),$9)>0) or (case when $10 then strpos(o.search_text,$9)>0 else to_tsvector('simple',o.search_text) @@ plainto_tsquery('simple',$9) end))
 ), grouped as (select case when $4 in ('run','history') then id else item end as k,
 max("watchDate") as marked,min(published) as date,min(observed) as first,jsonb_agg(to_jsonb(details) order by published,source,id) as appearances from details group by 1),
 ranked as (select *,row_number() over(order by case when $4='edition' then date end asc nulls last,
 case when $4='watch' then marked end desc,case when $4='history' then first end desc, date desc nulls last,k) as num from grouped), page as (select * from ranked order by num ${editorial ? '' : 'limit 12'} offset $11)
 select (select count(*)::int from grouped) as total,(select ((num-1)/12+1)::int from ranked where k=(select item from news_positions where workspace=$1 and edition=$3)) as "positionPage",coalesce(jsonb_agg(appearances order by num),'[]') as items from page`
  const result = await s.one(
    query,
    ids,
    f.id ?? null,
    v,
    f.source || null,
    f.topic || null,
    f.day ? validDay(f.day) : null,
    edition?.zone || cal.zone,
    fold(f.q),
    f.exact,
    editorial ? 0 : (f.page - 1) * 12,
    shift(editorial ? dayAt(at, cal.zone) : cal.today, -6),
    from,
    to,
    f.platform ?? null,
    f.tag ?? null,
    f.state ?? null,
    !!f.saved,
    !!f.important,
    ...(editorial ? [at] : [])
  )
  if (editorial) result.items = editorialPage(result.items, at, f.order!, f.page, f.topic)
  return {
    ...result,
    freshness:
      v === 'latest'
        ? await s.one(
            `select max((last_result->>'checked')::timestamptz) as last,min(due) as next,
    coalesce(bool_or(status='Checking' or failures>0 or due<now()-interval '5 minutes' or last_result->>'status' in ('Partial','Gap','Unavailable','Rate limited')),true) partial
    from news_sources where workspace=$1 and status in ('Active','Checking') and ($2::uuid is null or id=$2)`,
            f.source ?? null
          )
        : undefined,
    detail: v === 'story' && result.total ? await story(s, { observation: f.id }) : undefined,
    pending,
    coverage: edition?.coverage,
    summary: run ? { ...run.summary, rows: undefined } : undefined,
  }
}
export async function operate(pool: Pool, actor: Actor, op: string, b: Input) {
  check(b && typeof b === 'object' && !Array.isArray(b) && JSON.stringify(b).length < 12000)
  if (op === 'story') return scoped(pool, actor, false, (s) => story(s, b))
  if (op === 'thumbnail') {
    const row = await scoped(pool, actor, false, (s) => photoSource(s, b.id))
    return photo(row)
  }
  if (op === 'preview') return preview(b)
  if (op === 'collect') {
    check(['Refresh', 'Catch up', 'Playlist'].includes(b.mode))
    return collect(pool, actor, uuid(b.id), b.mode)
  }
  return scoped(pool, actor, true, async (s) => {
    if (op === 'source') return saveSource(s, b)
    if (op === 'capture') return capture(s, b)
    if (op === 'analysis') return analyze(s, b)
    if (op === 'mark') return mark(s, b)
    if (op === 'combine') return combine(s, b)
    if (op === 'act') return act(s, b)
    if (op === 'build') return { id: await buildDay(s, b.day, true) }
    if (op === 'zone')
      return s.one(
        'update news_settings set zone=$2,last_day=null where id=$1 returning zone',
        parse(zone, b.zone)
      )
    check(false, 'Unsupported action')
  })
}
