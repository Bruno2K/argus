import { perform, once } from './work'
import { capabilities, planningOnly } from './work-contract'
import { archiveDecision } from './work-library'
import { randomBytes } from 'node:crypto'
import { Pool } from 'pg'
import { z } from 'zod'
import { HttpException, UnauthorizedException } from '@nestjs/common'
import { digest } from '../password'
import { Scope, scoped, check, Input, uuid } from '../library'
import { key, keys, short, parse } from '../planning/portfolio'
import { operations, Operation } from './contracts'
import { cite, Grant, hierarchy, list, read } from './resources'
import { decide, enqueue } from './reviews'

const issue = z.strictObject({
  label: short,
  whole: z.boolean().default(false),
  capabilities: z.array(z.enum(capabilities)).max(capabilities.length).default([]),
  documents: keys,
  folders: keys,
  permission: z.enum(['read', 'idea', 'append']),
})
const audit = (s: Scope, id: string | null, action: string, ok = true) =>
  s.rows(
    'insert into assistant_events(workspace,client,action,allowed) values($1,$2,$3,$4)',
    id,
    action,
    ok
  )
export async function dashboard(s: Scope) {
  const clients = await s.rows(
    'select * from assistant_clients where workspace=$1 order by created desc'
  )
  const reviews = await s.rows(`select r.*,exists(select 1 from jsonb_array_elements(r.sources) p
 left join documents d on d.workspace=r.workspace and d.id=(p->>'document')::uuid
 where d.id is null or d.archived or d.head<>(p->>'version')::int) as stale
 from assistant_reviews r where r.workspace=$1 order by created desc`)
  const events = await s.rows(
    'select * from assistant_events where workspace=$1 order by created desc limit 60'
  )
  const archives = await s.rows('select * from client_archives where workspace=$1 order by created desc')
  return { clients, reviews, events, archives }
}
function safe(b: Input, max = 60000) {
  check(b && typeof b === 'object' && !Array.isArray(b))
  const serialized = JSON.stringify(b)
  check(
    serialized.length <= max && !/argus4_[a-f0-9]{64}|\\u0000/i.test(serialized),
    'Remove credentials or invalid input.'
  )
}
function validateNews(whole: boolean, caps: string[]) {
  const has = (k: string) => caps.includes(k)
  check(
    !has('research') || (whole && has('history') && has('news')),
    'Research needs the entire workspace, history and news.'
  )
  check(!has('news') || whole, 'Newsletter history requires entire workspace access.')
  check(!(has('watch') || has('news_file')) || has('news'), 'Select newsletter history first.')
  check(
    !has('news_file') || (has('documents') && has('organize')),
    'Filing requires document and organization access.'
  )
}
export async function owner(s: Scope, op: string, b: Input) {
  safe(b)
  if (op === 'archive-decision') {
    const input = parse(z.strictObject({ id: key, action: z.enum(['approve', 'reject', 'restore']) }), b)
    const result = await archiveDecision(s, input.id, input.action)
    await audit(s, result.client, 'owner_archive_' + input.action)
    return result
  }
  if (op === 'news-access') {
    const { id, capability, enabled } = parse(
      z.strictObject({
        id: key,
        capability: z.enum(['news', 'watch', 'news_file', 'research']),
        enabled: z.boolean(),
      }),
      b
    )
    const g = await s.one(
      'select capabilities from assistant_clients where workspace=$1 and id=$2 and whole and revoked is null',
      id
    )
    const caps = new Set<string>(g.capabilities)
    if (enabled) caps.add(capability)
    else {
      caps.delete(capability)
      if (capability === 'news') {
        caps.delete('watch')
        caps.delete('research')
        caps.delete('news_file')
      }
    }
    validateNews(true, [...caps])
    await s.one(
      'update assistant_clients set capabilities=$3 where workspace=$1 and id=$2 and whole and revoked is null returning id',
      id,
      [...caps]
    )
    await audit(s, id, 'owner_' + (enabled ? 'allow_' : 'remove_') + capability)
    return { id }
  }
  if (op === 'rotate') {
    const id = uuid(b.id)
    await s.one('select id from assistant_clients where workspace=$1 and id=$2 and revoked is null', id)
    const token = 'argus4_' + randomBytes(32).toString('hex')
    await s.one(
      'update assistant_keys k set verifier=$3 from assistant_clients c where c.workspace=$1 and c.id=$2 and k.client=c.id returning c.id',
      id,
      digest(token)
    )
    await audit(s, id, op)
    return { id, token }
  }
  if (op === 'issue') {
    const g = parse(issue, b)
    validateNews(g.whole, g.capabilities)
    check(
      g.whole === (g.folders.length + g.documents.length === 0),
      'Select workspace or specific resources.'
    )
    check(
      g.whole || !g.capabilities.some((x) => planningOnly.has(x)),
      'Planning requires workspace access.'
    )
    check(
      !g.capabilities.some((x) => planningOnly.has(x)) || g.capabilities.includes('planning'),
      'Select planning read access.'
    )
    check(
      (!g.capabilities.includes('upload') && !g.capabilities.includes('commit')) ||
        g.capabilities.includes('documents'),
      'Uploads and direct revisions require document editing.'
    )
    const docs = await s.rows(
      'select id from documents where workspace=$1 and not archived and id=any($2::uuid[])',
      g.documents
    )
    const nodes = await s.rows(hierarchy + ' select id from tree where id=any($2)', g.folders)
    check(
      docs.length === g.documents.length && nodes.length === g.folders.length,
      'Select active resources.'
    )
    const { id } = await s.one(
      'insert into assistant_clients(workspace,label,documents,folders,permission,whole,capabilities) values($1,$2,$3,$4,$5,$6,$7) returning id',
      g.label,
      g.documents,
      g.folders,
      g.permission,
      g.whole,
      g.capabilities
    )
    const token = 'argus4_' + randomBytes(32).toString('hex')
    await s.rows(
      'insert into assistant_keys(client,verifier) select id,$3 from assistant_clients where workspace=$1 and id=$2',
      id,
      digest(token)
    )
    await audit(s, id, op)
    return { id, token }
  }
  if (op === 'revoke') {
    const { id } = await s.one(
      'update assistant_clients set revoked=coalesce(revoked,now()) where workspace=$1 and id=$2 returning id',
      uuid(b.id)
    )
    await audit(s, id, op)
    return { id }
  }
  if (op === 'read') return read(s, null, parse(operations.read, b))
  if (op === 'propose') return enqueue(s, null, b)
  if (op === 'approve' || op === 'reject' || op === 'retry') {
    const { id } = parse(z.strictObject({ id: key }), b)
    const result = await decide(s, id, op)
    await audit(
      s,
      (await s.one('select client from assistant_reviews where workspace=$1 and id=$2', id)).client,
      op
    )
    return result
  }
  check(false, 'Unknown action')
}
async function execute(s: Scope, g: Grant, op: Operation, b: Input) {
  if (g.revoked) throw new UnauthorizedException()
  safe(
    b,
    op === 'upload'
      ? 12000000
      : op === 'draft' || op === 'document_commit' || op === 'roadmap'
        ? 5000000
        : op === 'research_save'
          ? 160000
          : 60000
  )
  switch (op) {
    case 'browse':
    case 'search':
      return list(s, g, op, parse(operations[op], b))
    case 'read':
      return read(s, g, parse(operations.read, b))
    case 'cite':
      return cite(s, g, parse(operations.cite, b))
    case 'propose':
      const { requestId, ...payload } = parse(operations.propose, b)
      return requestId
        ? once(s, g, op, requestId, payload, () => enqueue(s, g, payload))
        : enqueue(s, g, payload)
    default:
      return perform(s, g, op, b)
  }
}
export async function client(pool: Pool, header: string | undefined, op: Operation, b: Input) {
  if (!header || !/^Bearer argus4_[a-f0-9]{64}$/.test(header)) throw new UnauthorizedException()
  const verifier = digest(header.slice(7))
  const auth = (
    await pool.query(
      `select c.id,c.workspace as "workspaceId",w.owner_id as "ownerId"
 from assistant_keys k join assistant_clients c on k.client=c.id join workspaces w on w.id=c.workspace where k.verifier=$1`,
      [verifier]
    )
  ).rows[0]
  if (!auth) throw new UnauthorizedException()
  // Serialize access, publication and revocation with other workspace changes.
  const result = await scoped(pool, { ...auth, name: 'Client' }, true, async (s) => {
    const g = await s.one('select * from assistant_clients where workspace=$1 and id=$2', auth.id)
    const valid = (
      await s.rows(
        'select 1 from assistant_keys k join assistant_clients c on c.id=k.client where c.workspace=$1 and c.id=$2 and k.verifier=$3',
        g.id,
        verifier
      )
    ).length
    if (!valid) throw new UnauthorizedException()
    s.actor.name = 'Client · ' + g.id
    s.actor.client = g.id
    await s.db.query('savepoint client_operation')
    try {
      const value = await execute(s, g, op, b)
      await audit(s, g.id, op)
      return { value }
    } catch (e) {
      const code = (e as { code?: string }).code
      if (
        !(e instanceof HttpException) &&
        !['23505', '23514', '22001', '22P02', '22021', '22P05'].includes(code ?? '')
      )
        throw e
      await s.db.query('rollback to savepoint client_operation')
      await audit(s, g.id, op, false)
      return {
        error:
          e instanceof HttpException
            ? e
            : new HttpException('Invalid or conflicting change.', code === '23505' ? 409 : 400),
      }
    }
  })
  if (result.error) throw result.error
  return result.value
}
