import { z } from 'zod'
import { Scope, check, Input } from '../library'
import { guard, key, parse } from '../planning/portfolio'

// Derive the transport family from the frozen policy, never from the title or provider ID.
export const platform = `case p.config->>'kind' when 'Feed' then 'RSS / Atom' else p.config->>'kind' end`
export const eligible = `coalesce(p.config->>'endpoint','') !~* '^https://([a-z0-9.-]+\\.)?theguardian\\.com([/:]|$)' and coalesce(o.data->>'url','') !~* '^https://([a-z0-9.-]+\\.)?theguardian\\.com([/:]|$)'`
export const storyQuery = z.strictObject({
  observation: key,
  before: z.number().int().positive().optional(),
})
export const analysisInput = z.strictObject({
  observation: key,
  base: z.number().int().nonnegative(),
  body: z.string().trim().min(1).max(6000),
})
const source = `from news_observations o join news_policies p using(workspace,source,version)`
export async function story(s: Scope, b: Input, planning = true) {
  const { observation, before } = parse(storyQuery, b)
  const row = await s.one(
    `select o.item,o.id as observation,o.data->>'title' as title,o.data->>'url' as url,o.observed,o.published,o.version as policy,o.source,
 p.config->>'name' as publisher,p.config->>'scope' as section,${platform} as platform,(${eligible}) as shareable,
 coalesce(m.saved,false) saved,coalesce(m.state,'Unread') as state
 ${source} left join news_marks m on m.workspace=o.workspace and m.item=o.item
 where o.workspace=$1 and o.id=$2 ${s.actor.client ? 'and ' + eligible : ''}`,
    observation
  )
  const revisions = await s.rows(
    `select a.version,a.actor,a.created,a.body,a.observation,o.published,o.observed,o.data->>'url' as url,p.config->>'name' as publisher,o.version as policy
 ${source} join news_analysis a on a.workspace=o.workspace and a.observation=o.id
 where a.workspace=$1 and a.item=$2 and ($3::int is null or a.version<$3) ${s.actor.client ? 'and ' + eligible : ''}
 order by a.version desc limit 6`,
    row.item,
    before ?? null
  )
  const ideas = planning
    ? await s.rows(
        `with current_plans as (select distinct on(plan) * from plan_editions where workspace=$1 order by plan,version desc)
 select i.id,i.title,coalesce((select jsonb_agg(jsonb_build_object('id',l.id,'title',l.fields->>'Title','version',l.version) order by l.plan) from current_plans l where i.id=any(l.ideas)),'[]') plans
 from current_ideas i where i.workspace=$1 and (exists(select 1 from news_ideas n where n.workspace=i.workspace and n.idea=i.id and n.sources @> jsonb_build_array(jsonb_build_object('item',$2::uuid)))
 or exists(select 1 from news_marks m where m.workspace=i.workspace and m.item=$2 and (m.idea=i.id or i.pins @> jsonb_build_array(jsonb_build_object('document',m.document)))))
 order by i.created desc,i.id`,
        row.item
      )
    : undefined
  return {
    ...row,
    ideas,
    revisions: revisions.slice(0, 5),
    next: revisions.length > 5 ? revisions[4].version : null,
  }
}
export async function analyze(s: Scope, b: Input) {
  const a = parse(analysisInput, b)
  check(
    !/argus4_|Bearer |password=|token=|\\u0000/i.test(JSON.stringify(a.body)),
    'Remove credentials or invalid text.'
  )
  const x = await s.one(
    `select o.item,o.data->>'url' as url ${source} where o.workspace=$1 and o.id=$2 and ${eligible}`,
    a.observation
  )
  check(!!x.url, 'Analysis requires an eligible public citation.')
  const prev = (
    await s.rows(
      'select * from news_analysis where workspace=$1 and item=$2 order by version desc limit 1',
      x.item
    )
  )[0]
  if (
    prev?.version === a.base + 1 &&
    prev.body === a.body &&
    prev.observation === a.observation &&
    prev.actor === s.actor.name
  )
    return { id: prev.id, version: prev.version }
  guard((prev?.version ?? 0) === a.base, 'Analysis changed. Refresh and compare before saving.')
  return s.one(
    'insert into news_analysis(workspace,item,observation,version,actor,body) values($1,$2,$3,$4,$5,$6) returning id,version,created,observation',
    x.item,
    a.observation,
    a.base + 1,
    s.actor.name,
    a.body
  )
}
