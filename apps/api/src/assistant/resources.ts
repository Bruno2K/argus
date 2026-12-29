import { ForbiddenException } from '@nestjs/common'
import { Scope, Input, present } from '../library'
import { guard } from '../planning/portfolio'
import { Pin } from '../planning/model'

export type Grant = {
  label: string
  id: string
  whole: boolean
  capabilities: string[]
  documents: string[]
  folders: string[]
  permission: 'read' | 'append' | 'idea'
  revoked: Date | null
}
// Project and document relations never participate in the authorization graph.
// Traverse from active roots, carrying access downwards only. A direct document
// grant cannot discover even its parents.
export const hierarchy = `with recursive tree as (
 select id,parent,kind,name,($2::uuid[] is null or id=any($2)) as visible from nodes
 where workspace=$1 and parent is null and not archived
 union all
 select n.id,n.parent,n.kind,n.name,(t.visible or n.id=any($2::uuid[]))
 from tree t join nodes n on n.parent=t.id where n.workspace=$1 and not n.archived
)`
const visible =
  hierarchy +
  `, docs as (
 select d.id,d.title,d.head as version from documents d
 where d.workspace=$1 and not d.archived and
 ($2 is null or d.id=any($3::uuid[]) or exists(select 1 from memberships m join tree t on t.id=m.thread
 where m.workspace=$1 and m.document=d.id and t.visible))
)`
export async function list(s: Scope, g: Grant, op: 'browse' | 'search', b: Input) {
  const limit = b.limit ?? 25
  const rows = await s.rows(
    visible +
      (op === 'search'
        ? `, results as (
 select id,title,version,'document' as kind from docs d
 where $4::text is null or strpos(lower(title),lower($4))>0 or exists(
 select 1 from sections x where x.workspace=$1 and x.document=d.id and x.search @@ websearch_to_tsquery('simple',$4)))`
        : `, results as (
 select id,name as title,null::integer as version,case when kind='area' then 'collection' else kind end as kind
 from tree where visible and (case when $4::uuid is null then (case when $2 is null then parent is null else id=any($2) end) else parent=$4 and exists(select 1 from tree p where p.visible and p.id=$4) end)
 union all
 select id,title,version,'document' from docs d where
 case when $4 is null then (id=any($3) or ($2 is null and not exists(select 1 from memberships m join tree t on t.id=m.thread where m.workspace=$1 and m.document=d.id))) else exists(
 select 1 from memberships m join tree t on t.id=m.thread where m.workspace=$1 and m.document=d.id and t.id=$4 and t.visible) end)`) +
      ` select * from results where ($5::uuid is null or id>$5) order by id limit $6`,
    g.whole ? null : g.folders,
    g.documents,
    op === 'search' ? b.q || null : (b.parent ?? null),
    b.after ?? null,
    limit + 1
  )
  const items = rows.slice(0, limit).map(({ version, ...r }) => (version ? { ...r, version } : r))
  return { items, next: rows.length > limit ? items.at(-1).id : null }
}
function plain(node: Input): string {
  if (node.type === 'text') return node.text
  if (node.type === 'hardBreak') return '\n'
  if (node.type === 'media') return '[Attachment]'
  return (node.content ?? [])
    .map(plain)
    .join(['paragraph', 'heading', 'codeBlock'].includes(node.type) ? '' : '\n')
}
export async function folder(s: Scope, g: Grant, id: string) {
  await s.one(hierarchy + ' select id from tree where visible and id=$3', g.whole ? null : g.folders, id)
  return s.node(id)
}
export async function head(s: Scope, g: Grant | null, document: string, version?: number) {
  if (g)
    await s.one(
      visible + ' select id from docs where id=$4',
      g.whole ? null : g.folders,
      g.documents,
      document
    )
  const d = await s.doc(document)
  guard(
    !version || d.head === version,
    'The source changed. Read the current revision and submit a new proposal.'
  )
  const { body } = await s.one(
    'select body from revisions where workspace=$1 and document=$2 and version=$3',
    d.id,
    d.head
  )
  return { d, body }
}
// Called inside the same workspace write lock as the mutation. A visible copy
// permits reading. A global change needs every placement, including inactive
// paths which could become visible again when their collection is restored.
export async function writableHead(s: Scope, g: Grant | null, document: string, version?: number) {
  const current = await head(s, g, document, version)
  const id = current.d.id
  if (!g || g.whole || g.documents.includes(id)) return current
  const { covered } = await s.one(
    hierarchy + ` select not exists (
      select 1 from memberships m left join tree t on t.id=m.thread
      where m.workspace=$1 and m.document=$3 and t.visible is not true
    ) as covered`,
    g.folders,
    id
  )
  if (!covered) throw new ForbiddenException('Outside the client grant.')
  return current
}
function passage(d: Input, node: Input) {
  const anchor = node.attrs.id
  return {
    document: d.id,
    title: d.title,
    version: d.head,
    anchor,
    text: plain(node),
    link: '/api/client/passage/' + d.id + '/' + d.head + '/' + anchor,
  }
}
export async function cite(s: Scope, g: Grant | null, p: Pin) {
  const { d, body } = await head(s, g, p.document, p.version)
  return passage(d, present<Input>(body.content.find((n: Input) => n.attrs.id === p.anchor)))
}
export async function read(s: Scope, g: Grant | null, b: Input) {
  const { d, body } = await head(s, g, b.document, b.version)
  const offset = b.offset ?? 0
  const passages = body.content.slice(offset, offset + 30).map((n: Input) => passage(d, n))
  const next = offset + passages.length
  return {
    document: d.id,
    title: d.title,
    version: d.head,
    passages,
    nextOffset: next < body.content.length ? next : null,
  }
}
