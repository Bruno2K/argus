import { Scope, check, Input, string, uuid } from './library'
export async function search(s: Scope, q: Input) {
  const term = string(q.q, 180)
  const folder = q.folder === 'inbox' || !q.folder ? null : uuid(q.folder)
  for (const day of [q.from, q.to]) if (day) check(/^\d{4}-\d\d-\d\d$/.test(day))
  const rows = await s.rows(
    `with query as (select websearch_to_tsquery('simple',$2) term),
 matches as (
 select distinct on (d.id) d.id,s.anchor,s.heading,
 ts_headline('simple',s.content,term,'StartSel=⟦,StopSel=⟧,MaxWords=26,MinWords=8') excerpt,
 ts_rank_cd(s.search,term) as rank
 from documents d join sections s on d.id=s.document cross join query
 where d.workspace=$1 and s.workspace=$1 and not d.archived
 and (s.search @@ term or to_tsvector('simple',d.title) @@ term)
 and ($3::text is null or d.kind=$3)
 and ($4::text is null or $4=any(d.tags))
 and ($5::date is null or d.captured>=$5::date at time zone 'America/Sao_Paulo')
 and ($6::date is null or d.captured<($6::date+1)::timestamp at time zone 'America/Sao_Paulo')
 and (not $7::boolean or not exists(select 1 from memberships where document=d.id))
 and ($8::uuid is null or exists(select 1 from memberships m join nodes n on n.id=m.thread
 join nodes t on t.id=n.parent where m.document=d.id and $8 in(n.id,n.parent,t.parent)))
 order by d.id,rank desc,s.ordinal)
 select * from matches order by rank desc,id`,
    term,
    q.kind || null,
    q.tag || null,
    q.from || null,
    q.to || null,
    q.folder === 'inbox',
    folder
  )
  return rows
}
export async function links(s: Scope, id: string) {
  return s.rows(
    `select r.id,r.kind,r.source<>$2 as incoming,
 d.id as document,d.title,
 case when r.source=$2 then r.version end version,
 case when r.source=$2 then r.anchor end anchor
 from relations r join documents d on d.id=case when source=$2 then target else source end
 where r.workspace=$1 and $2 in (source,target) and d.workspace=$1 and not d.archived order by d.title,r.kind`,
    id
  )
}
export async function relate(s: Scope, b: Input) {
  const d = await s.doc(b.id),
    target = await s.doc(b.target)
  check(d.id !== target.id)
  const pin = b.kind === 'Cites'
  if (pin) {
    check(Number.isInteger(b.version))
    const r = await s.one(
      'select body from revisions where workspace=$1 and document=$2 and version=$3',
      target.id,
      b.version
    )
    check(
      r.body.content.some((x: Input) => x.attrs.id === uuid(b.anchor)),
      'Invalid section'
    )
  }
  return s.one(
    'insert into relations(workspace,source,target,kind,version,anchor) values($1,$2,$3,$4,$5,$6) returning id',
    d.id,
    target.id,
    b.kind,
    pin ? b.version : null,
    pin ? b.anchor : null
  )
}
