import { ForbiddenException } from '@nestjs/common'
import { randomUUID } from 'node:crypto'
import { check, Scope, Input, organize } from '../library'
import { command, download, publish, validate } from '../content'
import { guard } from '../planning/portfolio'
import { digest } from '../password'
import { folder, Grant, head, hierarchy, writableHead } from './resources'

export function allow(ok: unknown): asserts ok {
  if (!ok) throw new ForbiddenException('Outside the client grant.')
}
const stamp = (data: unknown) => digest(JSON.stringify(data))
const folderStamp = (n: Input) => stamp([n.id, n.name, n.parent, n.position, n.day])
const fresh = (a: string, b: string) => guard(a === b, 'This resource changed. Read it again.')
export async function folders(s: Scope, g: Grant, b: Input) {
  const limit = b.limit ?? 25
  const rows = await s.rows(
    hierarchy +
      ` select t.id,t.name,t.kind,n.position,to_char(n.day,'YYYY-MM-DD') as day,n.parent,
 case when p.visible then p.id end as parent_id, (n.system_key is not null or pt.id is not null) as protected
 from tree t join nodes n on n.id=t.id left join tree p on p.id=t.parent
 left join project_topics pt on pt.workspace=$1 and pt.topic=case when t.kind='thread' then t.parent else t.id end
 where t.visible and ($3::text is null or t.kind=$3) and strpos(lower(t.name),lower($4))>0
 and ($5::uuid is null or t.id=$5) and ($6::uuid is null or t.id>$6) order by t.id limit $7`,
    g.whole ? null : g.folders,
    b.kind === 'collection' ? 'area' : (b.kind ?? null),
    b.q ?? '',
    b.id ?? null,
    b.after ?? null,
    limit + 1
  )
  return {
    items: rows.slice(0, limit).map((n) => ({
      id: n.id,
      name: n.name,
      kind: n.kind === 'area' ? 'collection' : n.kind,
      day: n.day,
      parent: n.parent_id,
      protected: n.protected,
      stamp: folderStamp(n),
    })),
    next: rows.length > limit ? rows[limit - 1].id : null,
  }
}
async function metadata(s: Scope, g: Grant, d: Input) {
  const threads = await s.rows(
    hierarchy +
      ` select m.thread,m.featured from memberships m join tree t on t.id=m.thread
 where m.workspace=$1 and m.document=$3 and t.visible order by m.thread`,
    g.whole ? null : g.folders,
    d.id
  )
  return {
    document: d.id,
    title: d.title,
    tags: d.tags,
    kind: d.kind,
    head: d.head,
    threads,
    stamp: stamp([d.id, d.title, d.tags, d.head, threads]),
  }
}
function media(body: Input) {
  const files = new Set<string>()
  function walk(n: Input, depth = 0) {
    check(depth < 45 && n && (!n.content || Array.isArray(n.content)))
    if (n.type === 'media') files.add(n.attrs?.file)
    for (const child of n.content ?? []) walk(child, depth + 1)
  }
  walk(body)
  return [...files]
}
async function revision(s: Scope, g: Grant, b: Input) {
  const { d, body } = await head(s, g, b.document)
  if (!b.version || b.version === d.head) return { d, body, version: d.head }
  allow(g.capabilities.includes('history'))
  const r = await s.one(
    'select body from revisions where workspace=$1 and document=$2 and version=$3',
    d.id,
    b.version
  )
  return { d, body: r.body, version: b.version }
}
async function ownedDraft(s: Scope, g: Grant, document: string, id: string) {
  return s.one(
    `select d.id,d.seq,d.state,d.body,d.base from drafts d where d.workspace=$1 and d.document=$2 and d.id=$3
 and exists(select 1 from client_receipts where workspace=$1 and client=$4 and operation='draft' and result->>'id'=d.id::text and (result->>'seq')::int=d.seq)`,
    document,
    id,
    g.id
  )
}
export async function structured(s: Scope, g: Grant, b: Input) {
  const { d, body, version } = await revision(s, g, b)
  const info = await metadata(s, g, d)
  if (b.draft) {
    allow(g.capabilities.includes('documents'))
    return { ...info, draft: await ownedDraft(s, g, d.id, b.draft) }
  }
  const history = g.capabilities.includes('history')
    ? await s.rows(
        'select version,label,created from revisions where workspace=$1 and document=$2 order by version desc',
        d.id
      )
    : undefined
  return {
    ...info,
    body,
    version,
    history,
    attachments: media(body).map((file) => ({
      file,
      link: g.capabilities.includes('download')
        ? '/api/client/file/' + d.id + '/' + version + '/' + file
        : undefined,
    })),
  }
}
export async function attachment(s: Scope, g: Grant, b: Input) {
  const { d, body, version } = await revision(s, g, b)
  allow(media(body).includes(b.file))
  const { f, bytes } = await download(s, b.file)
  allow(f.document === d.id)
  const chunks: Buffer[] = []
  for await (const part of bytes) chunks.push(Buffer.from(part))
  const all = Buffer.concat(chunks),
    offset = b.offset ?? 0,
    end = Math.min(offset + 49152, all.length)
  check(offset < all.length)
  return {
    document: d.id,
    version,
    file: f.id,
    name: f.name,
    mime: f.mime,
    size: all.length,
    sha256: f.sha,
    offset,
    data: all.subarray(offset, end).toString('base64'),
    nextOffset: end < all.length ? end : null,
  }
}
async function placement(s: Scope, g: Grant, b: Input) {
  const n = await folder(s, g, b.thread)
  check(n.kind === 'thread')
  if (n.project) {
    allow(g.whole && g.capabilities.includes('projects'))
    check(n.project === b.project)
  } else check(!b.project)
  const input = { id: b.document, thread: b.thread, project: b.project }
  if (b.action === 'move') {
    check(b.from && b.from !== b.thread)
    const from = await folder(s, g, b.from)
    if (from.project) allow(g.whole && g.capabilities.includes('projects'))
    await s.one(
      'select 1 from memberships where workspace=$1 and thread=$2 and document=$3',
      from.id,
      b.document
    )
    await organize(s, 'unlink', { id: b.document, thread: from.id })
  } else check(!b.from)
  return organize(
    s,
    b.action === 'unlink' ? 'unlink' : b.action === 'primary' ? 'primary' : 'file',
    input
  )
}
export async function libraryWork(s: Scope, g: Grant, op: string, b: Input) {
  if (op === 'folders') return folders(s, g, b)
  if (op === 'document') return structured(s, g, b)
  if (op === 'download') return attachment(s, g, b)
  if (op === 'folder_create') {
    if (b.kind === 'collection') allow(g.whole && !b.parent)
    else {
      check(b.parent)
      await folder(s, g, b.parent)
    }
    return organize(s, 'add-node', { ...b, kind: b.kind === 'collection' ? 'area' : b.kind })
  }
  if (op === 'folder_update') {
    const n = await folder(s, g, b.id)
    fresh(b.stamp, folderStamp(n))
    check(!n.system_key && !n.project, 'Managed folder')
    if (b.parent) {
      check(n.kind !== 'area')
      await folder(s, g, b.parent)
    }
    if (b.direction) {
      allow(g.whole)
      check(!b.name && !b.parent && !b.day)
    } else check(b.name || b.parent || b.day)
    return organize(s, 'change-node', {
      ...b,
      direction: b.direction ? (b.direction === 'up' ? -1 : 1) : undefined,
    })
  }
  if (op === 'document_create') {
    if (b.thread) {
      const n = await folder(s, g, b.thread)
      check(n.kind === 'thread')
      if (n.project) allow(g.whole && g.capabilities.includes('projects'))
    } else allow(g.whole)
    return command(s, 'create', b)
  }
  if (op === 'placement') {
    // Membership operations affect only the individually authorized endpoints.
    const { d } = await head(s, g, b.document)
    fresh(b.stamp, (await metadata(s, g, d)).stamp)
    return placement(s, g, b)
  }
  const { d, body } = await writableHead(s, g, b.document, b.base)
  if (op === 'upload') return command(s, 'upload', { ...b, id: d.id })
  if (op === 'draft' || op === 'document_commit') {
    let seq = 0
    if (b.draft) {
      const draft = await ownedDraft(s, g, d.id, b.draft)
      guard(draft.seq === b.seq && draft.base === b.base && draft.state === 'draft')
      seq = draft.seq
    } else check(!b.seq)
    // A guessed private attachment must never be attachable by ID.
    const allowed = new Set(media(body))
    for (const file of media(b.body))
      if (!allowed.has(file))
        await s.one(
          "select id from client_receipts where workspace=$1 and client=$2 and operation='upload' and result->>'file'=$3 and result->>'document'=$4",
          g.id,
          file,
          d.id
        )
    if (op === 'document_commit') {
      const validated = await validate(s, d.id, { schema: 1, body: b.body })
      return publish(s, d, validated, b.label)
    }
    const draft = b.draft ?? randomUUID()
    const input = { ...b, id: d.id, draft, schema: 1, seq: seq + 1, previous: seq }
    await command(s, 'save', input)
    if (b.submit) await command(s, 'propose', input)
    return {
      id: draft,
      document: d.id,
      seq: seq + 1,
      base: d.head,
      state: b.submit ? 'proposed' : 'draft',
    }
  }
  fresh(b.stamp, (await metadata(s, g, d)).stamp)
  check(op === 'document_update' && (b.title || b.tags))
  if (b.tags) await organize(s, 'tag', { id: d.id, tags: b.tags })
  if (b.title) await organize(s, 'rename-document', { id: d.id, title: b.title })
  return { id: d.id }
}
export async function archiveTarget(s: Scope, g: Grant, kind: string, id: string) {
  if (kind === 'document') {
    const { d } = await writableHead(s, g, id)
    return { title: d.title, stamp: (await metadata(s, g, d)).stamp }
  }
  const n = await folder(s, g, id)
  check(n.kind === 'area' && !n.system_key)
  return { title: n.name, stamp: folderStamp(n) }
}
export async function archiveDecision(s: Scope, id: string, action: string) {
  const r = await s.one('select * from client_archives where workspace=$1 and id=$2 for update', id)
  const restore = action === 'restore'
  guard(r.state === (restore ? 'approved' : 'pending'))
  if (action !== 'reject') {
    if (!restore) {
      const g = await s.one('select * from assistant_clients where workspace=$1 and id=$2', r.client)
      allow(!g.revoked && g.capabilities.includes('archive'))
      fresh(r.stamp, (await archiveTarget(s, g, r.kind, r.target)).stamp)
    }
    await command(s, r.kind === 'document' ? 'archive' : 'change-node', {
      id: r.target,
      archived: !restore,
    })
  }
  return s.one(
    'update client_archives set state=$3 where workspace=$1 and id=$2 returning id,client,state',
    id,
    restore ? 'restored' : action === 'approve' ? 'approved' : 'rejected'
  )
}
