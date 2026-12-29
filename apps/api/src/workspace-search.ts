import { Scope, Input, check, string } from './library'
import { eligible } from './news/story'

export const searchKinds = [
  'Document',
  'Collection',
  'Topic',
  'Thread',
  'Story',
  'Research',
  'Idea',
  'Plan',
  'Project',
]

// Owner-only discovery. Every source is scoped before matching. News results
// point at an eligible observation, and each published document has one result.
export async function workspaceSearch(s: Scope, q: Input) {
  check(!s.actor.client)
  const term = string(q.q, 180)
  const kind = q.kind || null
  const tag = q.tag ? string(q.tag, 40) : null
  check(!kind || searchKinds.includes(kind))
  for (const day of [q.from, q.to])
    if (day) check(typeof day === 'string' && /^\d{4}-\d\d-\d\d$/.test(day))
  check(!q.from || !q.to || q.from <= q.to, 'Choose a valid date range.')
  const page = Number(q.page || 1)
  check(Number.isInteger(page) && page > 0 && page <= 100)
  const rows = await s.rows(
    `with query as (select websearch_to_tsquery('simple',$2) term),
 latest_reports as (
   select distinct on(report) report,seq,data,created from research_log where workspace=$1 order by report,seq desc
 ), latest_plans as (
   select distinct on(plan) id,plan,version,fields,ideas,created from plan_editions where workspace=$1 order by plan,version desc
 ), stories as (
   select distinct on(o.item) o.id,o.data->>'title' title,p.config->>'name' context,coalesce(o.published,o.observed) moment
   from news_observations o join news_policies p using(workspace,source,version)
   where o.workspace=$1 and o.matched and (${eligible})
   order by o.item,o.observed desc,o.id
 ), published as (
   select d.id,d.title,d.captured moment,d.tags,d.head, a.anchor,
      left(a.heading,160) heading,
      coalesce(f.context,d.kind) context,
      coalesce(a.rank,0) rank
   from documents d cross join query
   left join lateral (
     select x.anchor,x.heading,ts_rank_cd(x.search,term) rank from sections x
     where x.workspace=d.workspace and x.document=d.id and x.search @@ term
     order by rank desc,x.ordinal limit 1
   ) a on true
   left join lateral (
     select concat_ws(' / ',area.name,topic.name,t.name) context
     from memberships m join nodes t on t.workspace=m.workspace and t.id=m.thread
     join nodes topic on topic.workspace=t.workspace and topic.id=t.parent
     join nodes area on area.workspace=topic.workspace and area.id=topic.parent
     where m.workspace=d.workspace and m.document=d.id and not(t.archived or topic.archived or area.archived)
     order by m.featured desc,area.name,topic.name,t.name,t.id limit 1
   ) f on true
   where d.workspace=$1 and not d.archived and ($3::text is null or $3='Document')
     and ($4::text is null or $4=any(d.tags))
     and (a.anchor is not null or to_tsvector('simple',d.title) @@ term or to_tsvector('simple',array_to_string(d.tags,' ')) @@ term)
 ), records as (
   select n.id, case n.kind when 'area' then 'Collection' when 'topic' then 'Topic' else 'Thread' end as kind,
     n.name title, coalesce(n.day::timestamp at time zone 'America/Sao_Paulo',now()) moment, concat_ws(' / ',grand.name,parent.name) context,
     '' body, '#/documents?folder='||n.id href from nodes n
     left join nodes parent on parent.workspace=n.workspace and parent.id=n.parent
     left join nodes grand on grand.workspace=n.workspace and grand.id=parent.parent
     where n.workspace=$1 and not n.archived and not coalesce(parent.archived,false) and not coalesce(grand.archived,false)
   union all select id,'Story',title,moment,context,'','#/newsletters?tab=story&id='||id from stories
   union all select report,'Research',coalesce(data#>>'{narrative,title}',data->>'question'),created,data->>'topic',
      concat_ws(' ',data->>'question',data#>>'{narrative,deck}',data#>>'{narrative,summary}'),
      '#/research?report='||report||'&v='||seq from latest_reports
   union all select i.id,'Idea',i.title,i.created,'Ideas',i.note,
      '#/projects?tab=Ideas&id='||i.id||case when exists(select 1 from latest_plans l where i.id=any(l.ideas)) then '&view=converted' else '' end
      from current_ideas i where i.workspace=$1
   union all select id,'Plan',fields->>'Title',created,'Revision '||version,fields->>'Goal','#/projects?tab=Plans&mode=planView&id='||id from latest_plans
   union all select id,'Project',name,created,domain,summary,'#/projects?project='||id from current_projects where workspace=$1
 ), found as (
   select id,'Document' kind,title,moment,context,tags,
      case when anchor is not null then 'Matching passage: '||heading else 'Title or tags' end match,
      '#/documents?doc='||id||'&rev='||head||coalesce('&anchor='||anchor,'') href,rank from published
   union all
   select id,kind,title,moment,context,'{}'::text[],
      case when to_tsvector('simple',title) @@ term then 'Title' else 'Related description' end,
      href,ts_rank_cd(to_tsvector('simple',coalesce(title,'')),term)
   from records cross join query where $4 is null and ($3 is null or $3=kind)
     and to_tsvector('simple',concat_ws(' ',title,body,context)) @@ term
 )
 select id,kind,title,to_char(moment at time zone 'America/Sao_Paulo','YYYY-MM-DD') as day,context,tags,match,href
 from found where ($5::date is null or moment >= $5::date::timestamp at time zone 'America/Sao_Paulo')
 and ($6::date is null or moment < ($6::date+1)::timestamp at time zone 'America/Sao_Paulo')
 order by (lower(title)=lower($2)) desc nulls last,rank desc,moment desc,id,kind limit 13 offset $7`,
    term,
    kind,
    tag,
    q.from || null,
    q.to || null,
    (page - 1) * 12
  )
  return { rows: rows.slice(0, 12), more: page < 100 && rows.length > 12 }
}
