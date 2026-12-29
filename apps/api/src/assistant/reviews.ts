import { ForbiddenException, UnauthorizedException } from '@nestjs/common'
import { randomUUID } from 'node:crypto'
import { Scope, Input, check } from '../library'
import { validate, publish } from '../content'
import { portfolio, guard, parse, unique } from '../planning/portfolio'
import { Change, proposal } from './contracts'
import { cite, Grant, writableHead } from './resources'

const normalize = (x: string) =>
  x
    .normalize('NFKD')
    .toLowerCase()
    .replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
async function validateChange(s: Scope, g: Grant | null, change: Change, id?: string) {
  if (g?.revoked) throw new UnauthorizedException('Client revoked. Publication is blocked.')
  if (g && g.permission !== change.kind && !g.capabilities.includes('suggestions'))
    throw new ForbiddenException()
  check(unique(change.sources.map((p) => p.document + '/' + p.anchor)), 'Use distinct citations.')
  if (change.kind === 'append' && g && !id) await writableHead(s, g, change.sources[0].document)
  const sources = []
  for (const p of change.sources) {
    const { text, title } = await cite(s, g, p)
    sources.push({ ...p, title, excerpt: text.slice(0, 700) })
  }
  const title = normalize(change.title),
    text = normalize(change.text)
  check(title && text, 'Include a title and a description.')
  const other = await s.rows(
    `select request->>'title' as title,request->>'text' as body from assistant_reviews
 where workspace=$1 and state='pending' and request->>'kind'=$2 and id is distinct from $3::uuid
 and ($2='idea' or request#>>'{sources,0,document}'=$4) and client is not distinct from $5::uuid`,
    change.kind,
    id ?? null,
    change.sources[0].document,
    g?.id ?? null
  )
  if (change.kind === 'idea' && !id && g) {
    // Don't expose the existence of ideas outside this grant via duplicate errors.
    other.push(
      ...(await s.rows(
        "select request->>'title' as title, request->>'text' as body from assistant_reviews where workspace=$1 and client=$2 and state='approved' and request->>'kind'='idea'",
        g.id
      ))
    )
  }
  if (change.kind === 'idea' && (id || !g)) {
    const ideas = await s.rows(
      "select title,split_part(note,E'\\n\\nRationale: ',1) as body from current_ideas where workspace=$1"
    )
    other.push(...ideas)
  }
  guard(
    !other.some(
      (x) => (change.kind === 'idea' && normalize(x.title) === title) || normalize(x.body) === text
    ),
    'Similar submission already exists. Review before resubmitting.'
  )
  return sources
}
export async function enqueue(s: Scope, g: Grant | null, input: Input, previous?: string) {
  const change = parse(proposal, input)
  const sources = await validateChange(s, g, change)
  return s.one(
    'insert into assistant_reviews(workspace,client,request,sources,previous) values($1,$2,$3,$4,$5) returning id,state',
    g?.id ?? null,
    change,
    JSON.stringify(sources),
    previous ?? null
  )
}
async function apply(s: Scope, g: Grant | null, c: Change) {
  if (c.kind === 'idea')
    return portfolio(s, 'idea', {
      title: c.title,
      note: c.text + '\n\nRationale: ' + c.rationale,
      pins: c.sources,
    })
  const target = c.sources[0]
  const { d, body } = await writableHead(s, g, target.document, target.version)
  body.content.push({
    type: 'paragraph',
    attrs: { id: randomUUID() },
    content: [{ type: 'text', text: c.text }],
  })
  return publish(
    s,
    d,
    await validate(s, d.id, { schema: 1, body }),
    'Reviewed · ' + c.title.slice(0, 100)
  )
}
export async function decide(s: Scope, id: string, action: 'approve' | 'reject' | 'retry') {
  const r = await s.one('select * from assistant_reviews where workspace=$1 and id=$2 for update', id)
  guard(r.state === (action === 'retry' ? 'rejected' : 'pending'), 'This review has already changed.')
  let result = null
  if (action !== 'reject') {
    const g = r.client
      ? await s.one('select * from assistant_clients where workspace=$1 and id=$2', r.client)
      : null
    if (action === 'retry') return enqueue(s, g, r.request, id)
    await validateChange(s, g, r.request, id)
    result = await apply(s, g, r.request)
  }
  return s.one(
    'update assistant_reviews set state=$3,decided=now(),result=$4 where workspace=$1 and id=$2 returning id,state,result',
    id,
    action === 'approve' ? 'approved' : 'rejected',
    result
  )
}
