import { change, reports } from '../research/reports'
import { Scope, Input, check } from '../library'
import { portfolio, dataset, guard, blueprint } from '../planning/portfolio'
import { workflow } from '../planning/model'
import { command as plan } from '../planning/roadmaps'
import { digest } from '../password'
import { Grant, head, writableHead } from './resources'
import { libraryWork, archiveTarget, allow } from './work-library'
import { newsWork } from '../news/history'
import { Work, access, work, planningOnly } from './work-contract'

function permitted(g: Grant, op: Work) {
  const cap = access[op]
  if (cap === 'research')
    return (
      g.whole &&
      ['research', 'history', 'news'].every((k) => g.capabilities.includes(k)) &&
      (op === 'research_read' || g.capabilities.includes('suggestions')) &&
      (!['research_start', 'research_save'].includes(op) ||
        ['documents', 'organize'].every((k) => g.capabilities.includes(k)))
    )
  if (cap === 'news' || cap === 'watch' || cap === 'news_file') {
    const has = (k: string) => g.capabilities.includes(k)
    return (
      g.whole &&
      has('news') &&
      has(cap) &&
      (cap !== 'news_file' || (has('organize') && has('documents'))) &&
      (op !== 'newsletter_analyze' || has('commit')) &&
      (op !== 'newsletter_idea' || (has('ideas') && has('planning')))
    )
  }
  return !cap || (g.capabilities.includes(cap) && (!planningOnly.has(cap) || g.whole))
}
async function planning(s: Scope, op: Work, b: Input) {
  if (op === 'portfolio') {
    const d = await dataset(s)
    const records: Input[] = d[b.entity as keyof typeof d]
    const rows = records
      .map((r) => (r.id ? r : { ...r, id: r.topic }))
      .filter(
        (r) =>
          (!b.id || r.id === b.id) &&
          (!b.project || (b.entity === 'projects' ? r.id : r.project) === b.project) &&
          (!b.after || r.id > b.after)
      )
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    const limit = b.limit ?? 10
    return { items: rows.slice(0, limit), next: rows.length > limit ? rows[limit - 1].id : null }
  }
  if (op === 'project_edit' || op === 'idea_edit') {
    const project = op === 'project_edit'
    const old = await s.one(
      project
        ? 'select * from current_projects where workspace=$1 and id=$2'
        : 'select * from current_ideas where workspace=$1 and id=$2',
      b.id
    )
    guard(old.edition === b.edition)
    const data = project
      ? await blueprint(s, {
          name: b.name,
          domain: old.domain,
          summary: b.summary,
          links: b.links,
          docs: [],
        })
      : { title: b.title, note: b.note }
    if (project && b.name !== old.name) {
      const t = await s.one('select topic from project_topics where workspace=$1 and id=$2', b.id)
      const n = await s.node(t.topic)
      let name = b.name.slice(0, 120)
      if (
        (
          await s.rows(
            'select id from nodes where workspace=$1 and parent=$2 and id<>$3 and lower(name)=lower($4)',
            n.parent,
            n.id,
            name
          )
        ).length
      )
        name = b.name.slice(0, 109) + ' · ' + b.id.slice(0, 8)
      await s.rows('update nodes set name=$3 where workspace=$1 and id=$2', n.id, name)
    }
    return s.one(
      'insert into portfolio_edits(workspace,kind,target,version,data,actor) values($1,$2,$3,$4,$5,$6) returning target as id,version as edition',
      project ? 'project' : 'idea',
      b.id,
      b.edition + 1,
      data,
      s.actor.name
    )
  }
  if (op === 'roadmap') {
    if (b.previous) {
      const previous = await s.one(
        'select draft from proposals where workspace=$1 and id=$2',
        b.previous
      )
      check(previous.draft === b.draft)
      const author = await s.one(
        "select client from client_receipts where workspace=$1 and operation='roadmap' and result->>'id'=$2",
        b.previous
      )
      allow(author.client === s.actor.client)
    } else check(!b.draft)
    return plan(s, 'propose', b)
  }
  if (op === 'progress') {
    const p = await s.one('select domain from projects where workspace=$1 and id=$2', b.project)
    const final = workflow(p.domain).at(-1)
    const last = (
      await s.rows(
        'select state from work_events where workspace=$1 and project=$2 and item=$3 order by seq desc limit 1',
        b.project,
        b.item
      )
    )[0]
    allow(b.status !== final && last?.state.status !== final)
    check((b.action === 'Status') === !!b.status && (b.action === 'Forecast') === (b.date !== undefined))
    const event = await plan(s, 'activity', b)
    return { id: event.id, seq: event.seq, status: event.state.status }
  }
  if (op === 'idea') {
    for (const p of b.pins) await head(s, null, p.document, p.version)
    guard(
      !(
        await s.rows(
          'select id from current_ideas where workspace=$1 and lower(trim(title))=lower($2)',
          b.title
        )
      ).length,
      'Idea title already exists.'
    )
  }
  return portfolio(s, op, b)
}
async function run(s: Scope, g: Grant, op: Work, b: Input) {
  if (op === 'capabilities')
    return {
      client: g.id,
      label: g.label,
      whole: g.whole,
      capabilities: g.capabilities,
      permission: g.permission,
      operations: (Object.keys(work) as Work[]).filter((k) => permitted(g, k)),
    }
  if (op === 'research_read') return reports(s, b)
  if (op === 'research_start') return change(s, 'start', b, '')
  if (op === 'research_save') {
    // Only edit a draft this client started. Owner work stays on the proposal path.
    const result = await reports(s, { report: b.report })
    allow(
      'history' in result &&
        result.history.at(-1)?.actor === s.actor.name &&
        !result.history[0].data.approved
    )
    return change(s, 'save', b, '')
  }
  if (op === 'research_propose') return change(s, 'proposal', b, '')
  if (op.startsWith('newsletter_')) return newsWork(s, op, b, g.capabilities.includes('planning'))
  if (op === 'archive') {
    const target = await archiveTarget(s, g, b.kind, b.id)
    guard(target.stamp === b.stamp)
    return s.one(
      'insert into client_archives(workspace,client,kind,target,title,stamp,reason) values($1,$2,$3,$4,$5,$6,$7) returning id,state',
      g.id,
      b.kind,
      b.id,
      target.title,
      target.stamp,
      b.reason
    )
  }
  if (planningOnly.has(access[op] ?? '')) return planning(s, op, b)
  const result = await libraryWork(s, g, op, b)
  return op === 'upload' ? { ...result, document: b.document } : result
}
export async function perform(s: Scope, g: Grant, op: Work, input: Input) {
  allow(permitted(g, op))
  if (op === 'research_start' && input?.observation) allow(g.capabilities.includes('news_file'))
  if (op === 'newsletter_file' && input?.action === 'idea')
    allow(g.capabilities.includes('ideas') && g.capabilities.includes('planning'))
  const parsed = work[op].safeParse(input)
  check(parsed.success, 'Invalid parameters. Check the tool schema.')
  const { requestId, ...b } = parsed.data as Input
  if (op === 'research_save' && b.addRefs?.some((ref: Input) => ref.observation))
    allow(g.capabilities.includes('news_file'))
  if (!requestId) return run(s, g, op, b)
  return once(s, g, op, requestId, b, () => run(s, g, op, b))
}
export async function once(
  s: Scope,
  g: Grant,
  op: string,
  id: string,
  b: Input,
  fn: () => Promise<Input>
) {
  const fingerprint = digest(JSON.stringify([op, b]))
  const old = (
    await s.rows(
      'select fingerprint,result from client_receipts where workspace=$1 and client=$2 and request=$3',
      g.id,
      id
    )
  )[0]
  if (old) {
    guard(old.fingerprint === fingerprint, 'Use a fresh requestId for changed input.')
    return old.result
  }
  const result = await fn()
  await s.rows(
    'insert into client_receipts(workspace,client,request,operation,fingerprint,result) values($1,$2,$3,$4,$5,$6)',
    g.id,
    id,
    op,
    fingerprint,
    result
  )
  return result
}
// Both native owner publication endpoints must re-authorize an assistant submission.
export async function checkSubmission(s: Scope, op: 'draft' | 'roadmap', id: unknown) {
  const source = (
    await s.rows(
      `select c.*,r.result from client_receipts r join assistant_clients c on c.id=r.client and c.workspace=r.workspace
 where r.workspace=$1 and r.operation=$2 and r.result->>'id'=$3 order by r.created desc limit 1`,
      op,
      String(id).toLowerCase()
    )
  )[0]
  if (!source) return
  allow(!source.revoked && permitted(source, op))
  if (op === 'draft') await writableHead(s, source, source.result.document, source.result.base)
}
