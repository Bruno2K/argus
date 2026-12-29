import { BadRequestException, NotFoundException, ConflictException } from '@nestjs/common'
import { Pool, PoolClient } from 'pg'
export type Actor = { workspaceId: string; ownerId: string; name: string; client?: string }
export function check(ok: unknown, message = 'Invalid request'): asserts ok {
  if (!ok) throw new BadRequestException(message)
}
export function present<T>(item: T | undefined): T {
  if (!item) throw new NotFoundException('Item unavailable')
  return item
}
export function string(v: unknown, max = 120) {
  check(typeof v === 'string' && v.trim() && v.length <= max, 'Enter a valid name or value')
  return v.trim()
}
export function uuid(x: unknown) {
  check(
    typeof x === 'string' && /^[a-f\d]{8}(-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(x),
    'Invalid identifier'
  )
  return x
}
function tags(v: unknown) {
  check(Array.isArray(v) && v.length <= 24, 'Use at most 24 tags')
  return Array.from(new Set(v.map((t) => string(t, 40).toLowerCase())))
}
export type Input = Record<string, any>
// Only the registered topic and its direct threads carry a project identity.
const nodeQuery = `select n.*,to_char(n.day,'YYYY-MM-DD') as day,pt.id as project
 from nodes n left join project_topics pt
 on pt.workspace=n.workspace and pt.topic=case when n.kind='thread' then n.parent else n.id end`
export class Scope {
  constructor(
    readonly db: PoolClient,
    readonly actor: Actor
  ) {}
  get w() {
    return this.actor.workspaceId
  }
  async rows(sql: string, ...args: unknown[]) {
    return (await this.db.query(sql, [this.w, ...args])).rows
  }
  async one(sql: string, ...args: unknown[]) {
    return present((await this.rows(sql, ...args))[0])
  }
  async doc(id: unknown) {
    return this.one('select * from documents where workspace=$1 and id=$2 and not archived', uuid(id))
  }
  async node(id: unknown) {
    return this.one(nodeQuery + ' where n.workspace=$1 and n.id=$2', uuid(id))
  }
}
export async function scoped<T>(
  pool: Pool,
  actor: Actor,
  write: boolean,
  run: (s: Scope) => Promise<T>
) {
  const db = await pool.connect()
  try {
    await db.query(write ? 'begin' : 'begin isolation level repeatable read read only')
    const s = new Scope(db, actor)
    await s.one(
      'select id from workspaces where id=$1 and owner_id=$2' + (write ? ' for update' : ''),
      actor.ownerId
    )
    const result = await run(s)
    await db.query('commit')
    return result
  } catch (err: any) {
    await db.query('rollback')
    if (err.code === '23505') throw new ConflictException('That name or link already exists.')
    if (['22007', '22008', '22P02', '23514', '22001', '22021', '22P05'].includes(err.code))
      throw new BadRequestException('Invalid value or date.')
    throw err
  } finally {
    db.release()
  }
}
export async function catalog(s: Scope) {
  const nodes = await s.rows(nodeQuery + ' where n.workspace=$1 order by n.position,n.name,n.id')
  const docs = await s.rows(
    'select id,title,tags,kind,captured,head from documents where workspace=$1 and not archived order by captured desc,id'
  )
  const memberships =
    await s.rows(`select m.thread,m.document,m.featured from memberships m join documents d
    on d.workspace=m.workspace and d.id=m.document where m.workspace=$1 and not d.archived`)
  const archived = await s.rows(
    'select id,title from documents where workspace=$1 and archived order by title'
  )
  return { nodes, docs, memberships, archived }
}
async function validParent(s: Scope, kind: string, id: string) {
  if (kind === 'area') return null
  const parent = await s.node(id)
  check(
    parent.kind === (kind === 'topic' ? 'area' : 'topic') && !parent.archived,
    'Choose an active destination'
  )
  check(parent.system_key !== 'Projects' && !parent.project, 'Project folders are managed by Projects.')
  if (parent.parent) check(!(await s.node(parent.parent)).archived)
  return parent.id
}
export async function organize(s: Scope, op: string, b: Input) {
  if (op === 'add-node') {
    check(['area', 'topic', 'thread'].includes(b.kind))
    const parent = await validParent(s, b.kind, b.parent)
    return s.one(
      `insert into nodes(workspace,kind,name,parent,position,day)
 values($1,$2,$3,$4,(select coalesce(max(position),0)+10 from nodes where workspace=$1),coalesce($5::date,current_date)) returning id`,
      b.kind,
      string(b.name),
      parent,
      b.day || null
    )
  }
  if (op === 'change-node') {
    const n = await s.node(b.id)
    if (b.direction) {
      check(n.kind === 'area' && [-1, 1].includes(b.direction))
      const list = await s.rows(
        "select id,position from nodes where workspace=$1 and kind='area' and not archived order by position"
      )
      const other = list[list.findIndex((a) => a.id === n.id) + b.direction]
      check(other && !n.archived, 'Already at the edge')
      await s.rows(
        'update nodes set position=case when id=$2 then $3::int else $4::int end where workspace=$1 and id in ($2,$5)',
        n.id,
        other.position,
        n.position,
        other.id
      )
    } else {
      check(!n.system_key && !n.project, 'This folder is protected.')
      if (b.archived != null) check(n.kind === 'area' && typeof b.archived === 'boolean')
      const parent = b.parent ? await validParent(s, n.kind, b.parent) : n.parent
      await s.rows(
        'update nodes set name=$3,parent=$4,archived=$5,day=coalesce($6::date,day) where workspace=$1 and id=$2',
        n.id,
        string(b.name ?? n.name),
        parent,
        b.archived ?? n.archived,
        b.day || null
      )
    }
    return { id: n.id }
  }
  if (op === 'create') {
    check(['Page', 'Note'].includes(b.kind) && typeof b.plain === 'string' && b.plain.length <= 50000)
    const d = await s.one(
      'insert into documents(workspace,title,kind,tags,plain) values($1,$2,$3,$4,$5) returning id',
      string(b.title, 180),
      b.kind,
      tags(b.tags),
      b.plain
    )
    if (b.thread) await organize(s, 'file', { id: d.id, thread: b.thread })
    return d
  }
  if (op === 'rename-document') {
    const d = await s.doc(b.id)
    return s.one(
      'update documents set title=$3 where workspace=$1 and id=$2 returning id',
      d.id,
      string(b.title, 180)
    )
  }
  if (op === 'tag') {
    const d = await s.doc(b.id)
    await s.rows('update documents set tags=$3 where workspace=$1 and id=$2', d.id, tags(b.tags))
    return { id: d.id }
  }
  if (['file', 'unlink', 'primary'].includes(op)) {
    const d = await s.doc(b.id),
      n = await s.node(b.thread)
    check(n.kind === 'thread' && !n.archived)
    if (b.project) check(n.project === uuid(b.project).toLowerCase(), 'Choose a thread in this project')
    if (op === 'file') {
      if (n.project) {
        const parent = await s.node(n.parent)
        check(!parent.archived && !(await s.node(parent.parent)).archived)
        // The workspace lock serializes both entry points. A stale placement
        // cannot silently move, unlink or demote another thread's primary page.
        const [previous] = await s.rows(
          `select m.thread from memberships m join nodes t on t.workspace=m.workspace and t.id=m.thread
           where m.workspace=$1 and t.parent=$2 and m.document=$3`,
          n.parent,
          d.id
        )
        if (previous?.thread === n.id) return { id: d.id }
        if (previous || b.from) {
          if (!previous || !b.from || previous.thread !== uuid(b.from).toLowerCase())
            throw new ConflictException(
              'Already filed or moved. Check the project brief to change its thread.'
            )
          await s.rows(
            'delete from memberships where workspace=$1 and thread=$2 and document=$3',
            previous.thread,
            d.id
          )
        }
      } else await validParent(s, 'thread', n.parent)
      await s.rows(
        'insert into memberships(workspace,thread,document) values($1,$2,$3) on conflict do nothing',
        n.id,
        d.id
      )
    } else if (op === 'unlink') {
      await s.rows(
        'delete from memberships where workspace=$1 and thread=$2 and document=$3',
        n.id,
        d.id
      )
    } else {
      check(d.kind === 'Page', 'Choose a page as the primary document')
      await s.one(
        'select 1 from memberships where workspace=$1 and thread=$2 and document=$3',
        n.id,
        d.id
      )
      await s.rows('update memberships set featured=false where workspace=$1 and thread=$2', n.id)
      await s.rows(
        'update memberships set featured=true where workspace=$1 and thread=$2 and document=$3',
        n.id,
        d.id
      )
    }
    return { id: d.id }
  }
  throw new BadRequestException('Unknown action')
}
