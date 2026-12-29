import { links, relate } from './discovery'
import { BadRequestException, ConflictException } from '@nestjs/common'
import { getSchema } from '@tiptap/core'
import { createHash, randomUUID } from 'node:crypto'
import { extensions, tracked, safeHref } from './blocks'
import { check, Scope, uuid, string, Input, organize } from './library'
import { bucket, storageClient } from './storage'
const schema = getSchema(extensions())
export function number(n: unknown) {
  check(typeof n === 'number' && Number.isInteger(n) && n > 0 && n <= 2147483647, 'Invalid version')
  return n
}
export async function validate(s: Scope, id: string, b: Input) {
  check(b.schema === 1, 'Unknown schema. The published version is unchanged.')
  check(
    b.body?.type === 'doc' && JSON.stringify(b.body).length <= 2000000,
    'Invalid or oversized document'
  )
  const ids = new Set<string>(),
    files = new Map<string, any>()
  function walk(node: any, depth: number) {
    check(
      depth < 45 && node && typeof node.type === 'string' && Object.hasOwn(schema.nodes, node.type),
      'Unsupported block. Update the editor or remove this block.'
    )
    const a = node.attrs ?? {}
    const spec = schema.nodes[node.type].spec.attrs ?? {}
    check(
      Object.keys(a).every((k) => Object.hasOwn(spec, k)),
      'Unknown block attributes'
    )
    for (const [key, v] of Object.entries(a)) {
      if (key === 'colwidth')
        check(
          v === null ||
            (Array.isArray(v) &&
              v.length <= 50 &&
              v.every((x) => Number.isInteger(x) && x >= 0 && x <= 3000))
        )
      else check(v == null || ['string', 'boolean', 'number'].includes(typeof v))
    }
    if (tracked.includes(node.type)) {
      const block = uuid(a.id)
      check(!ids.has(block) && ids.size < 20000, 'Duplicate or excessive blocks')
      ids.add(block)
    }
    for (const [k, limit] of Object.entries({ colspan: 50, rowspan: 50, level: 6, start: 100000 }))
      if (k in a) check(number(a[k]) <= limit)
    if (a.language) check(typeof a.language === 'string' && /^[\w.+-]{1,40}$/.test(a.language))
    if (a.align) check(['left', 'right', 'center', 'justify'].includes(a.align))
    for (const k of ['open', 'checked']) if (k in a) check(typeof a[k] === 'boolean')
    if (node.type === 'media') files.set(uuid(a.file), a)
    check(!node.marks || Array.isArray(node.marks))
    for (const m of node.marks ?? []) {
      check(m && Object.hasOwn(schema.marks, m.type), 'Unknown formatting')
      if (m.type === 'link') {
        check(safeHref(m.attrs?.href), 'Unsafe or unsupported link')
        m.attrs = { href: m.attrs.href, target: null, rel: 'noopener noreferrer nofollow' }
      }
    }
    check(!node.content || Array.isArray(node.content))
    for (const child of node.content ?? []) walk(child, depth + 1)
  }
  try {
    walk(b.body, 0)
    const doc = schema.nodeFromJSON(b.body)
    doc.check()
    if (files.size) {
      const available = await s.rows(
        'select id,name,mime from files where workspace=$1 and document=$2 and id=any($3::uuid[])',
        id,
        [...files.keys()]
      )
      check(available.length === files.size, 'Attachment unavailable for this document')
      doc.descendants((node) => {
        if (node.type.name === 'media')
          check(
            available.some(
              (f) => f.id === node.attrs.file && f.mime === node.attrs.mime && f.name === node.attrs.name
            ),
            'Attachment metadata mismatch'
          )
      })
    }
    return doc.toJSON()
  } catch (e) {
    if (e instanceof BadRequestException) throw e
    throw new BadRequestException('Invalid document structure. Your published copy is unchanged.')
  }
}
export async function load(s: Scope, id: string, version?: string) {
  const d = await s.doc(id)
  const v = version ? number(Number(version)) : d.head
  const rev = await s.one(
    'select * from revisions where workspace=$1 and document=$2 and version=$3',
    d.id,
    v
  )
  const history = await s.rows(
    'select id,version,label,author,created,restored_from from revisions where workspace=$1 and document=$2 order by version desc',
    d.id
  )
  const drafts = await s.rows(
    "select * from drafts where workspace=$1 and document=$2 and state in ('draft','proposed') order by saved desc",
    d.id
  )
  return { head: d.head, rev, history, drafts, links: await links(s, d.id) }
}
async function upload(s: Scope, id: string, b: Input) {
  const name = string(b.name, 160)
  check(!/[\/\\\x00-\x1f]/.test(name), 'Invalid filename')
  check(typeof b.data === 'string' && /^[A-Za-z0-9+/]+={0,2}$/.test(b.data))
  const data = Buffer.from(b.data, 'base64')
  check(data.length > 0 && data.length <= 8388608, 'Choose a file up to 8 MiB')
  const { fileTypeFromBuffer } = await import('file-type')
  const type = await fileTypeFromBuffer(data).catch(() => undefined)
  const mime = type?.mime
  check(
    mime &&
      ['image/png', 'image/jpeg', 'application/pdf', 'audio/mpeg', 'audio/wav', 'audio/ogg'].includes(
        mime
      ) &&
      mime === b.mime,
    'Unsupported file or mismatched content type'
  )
  const file = randomUUID(),
    sha = createHash('sha256').update(data).digest('hex')
  await storageClient().putObject(bucket, s.w + '/' + file, data, data.length, { 'Content-Type': mime })
  await s.rows(
    'insert into files(workspace,document,id,name,mime,size,sha) values($1,$2,$3,$4,$5,$6,$7)',
    id,
    file,
    name,
    mime,
    data.length,
    sha
  )
  return { file, name, mime }
}
export async function download(s: Scope, id: string) {
  const f = await s.one(
    'select f.* from files f join documents d on d.id=f.document where f.workspace=$1 and f.id=$2 and not d.archived',
    uuid(id)
  )
  const bytes = await storageClient().getObject(bucket, s.w + '/' + f.id)
  return { f, bytes }
}
function current(base: number, head: number) {
  if (base !== head)
    throw new ConflictException(
      'A newer version was published. Your draft is safe. Review both versions before continuing.'
    )
}
export async function publish(s: Scope, d: Input, body: any, label: string, restored?: number) {
  const version = d.head + 1
  await s.rows(
    'insert into revisions(workspace,document,version,body,author,label,restored_from) values($1,$2,$3,$4,$5,$6,$7)',
    d.id,
    version,
    body,
    s.actor.name,
    string(label),
    restored ?? null
  )
  await s.rows("update documents set head=$3,plain='' where workspace=$1 and id=$2", d.id, version)
  return { id: d.id, version }
}
export async function command(s: Scope, op: string, b: Input) {
  if (op === 'archive') {
    check(typeof b.archived === 'boolean')
    if (b.archived)
      await s.rows(
        'update memberships set featured=false where workspace=$1 and document=$2',
        uuid(b.id)
      )
    return s.one(
      'update documents set archived=$3 where workspace=$1 and id=$2 returning id',
      uuid(b.id),
      b.archived
    )
  }
  if (op === 'relate') return relate(s, b)
  if (op === 'unrelate')
    return s.one(
      'delete from relations where workspace=$1 and source=$2 and id=$3 returning id',
      uuid(b.id),
      uuid(b.link)
    )
  if (
    ![
      'save',
      'upload',
      'publish',
      'discard',
      'propose',
      'approve',
      'reject',
      'restore',
      'rebase',
    ].includes(op)
  )
    return organize(s, op, b)
  const d = await s.doc(b.id)
  if (op === 'restore') {
    current(number(b.base), d.head)
    const r = await s.one(
      'select body,version from revisions where workspace=$1 and document=$2 and version=$3',
      d.id,
      number(b.version)
    )
    return publish(s, d, r.body, 'Restored v' + r.version, r.version)
  }
  if (op === 'upload') return upload(s, d.id, b)
  const draft = uuid(b.draft),
    base = number(b.base),
    seq = number(b.seq)
  if (op === 'save') {
    check(base <= d.head)
    const body = await validate(s, d.id, b)
    const previous = b.previous === undefined || b.previous === 0 ? 0 : number(b.previous)
    check(previous < seq)
    const result = await s.rows(
      `insert into drafts(workspace,document,id,base,seq,body)
 values($1,$2,$3,$4,$5,$6)
 on conflict(id) do update set body=excluded.body,seq=excluded.seq,saved=now()
 where drafts.workspace=$1 and drafts.document=$2 and drafts.base=$4 and drafts.state='draft' and drafts.seq=$7 and drafts.seq<$5
 returning seq`,
      d.id,
      draft,
      base,
      seq,
      body,
      previous
    )
    if (!result.length) throw new ConflictException('Draft changed or closed. Reopen it to continue.')
    return { seq, head: d.head }
  }
  const saved = await s.one(
    "select * from drafts where workspace=$1 and document=$2 and id=$3 and state in ('draft','proposed')",
    d.id,
    draft
  )
  if (saved.seq !== seq || saved.base !== base)
    throw new ConflictException('Draft changed. Reload to compare.')
  if (op === 'rebase') {
    current(number(b.reviewed), d.head)
    check(saved.base !== d.head, 'Already current')
    const copy = await s.one(
      'insert into drafts(id,workspace,document,base,seq,body) values(gen_random_uuid(),$1,$2,$3,1,$4) returning *',
      d.id,
      d.head,
      saved.body
    )
    return copy
  }
  if (op === 'approve' || op === 'reject') {
    check(saved.state === 'proposed')
    await s.rows(
      'update drafts set state=$3 where workspace=$1 and id=$2',
      draft,
      op === 'approve' ? 'approved' : 'rejected'
    )
    if (op === 'reject') return { id: d.id }
    current(saved.base, d.head)
    return publish(s, d, saved.body, saved.label)
  }
  check(saved.state === 'draft')
  if (op === 'propose') {
    await s.rows(
      "update drafts set state='proposed',label=$3,saved=now() where workspace=$1 and id=$2",
      draft,
      string(b.label || 'Suggested revision')
    )
    return { id: d.id }
  }
  await s.rows(
    'update drafts set state=$3 where workspace=$1 and id=$2',
    draft,
    op === 'discard' ? 'discarded' : 'published'
  )
  if (op === 'discard') return { id: d.id }
  current(base, d.head)
  return publish(s, d, saved.body, b.label || 'Revision ' + (base + 1))
}
