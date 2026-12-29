import { beforeAll, afterAll, it, expect } from 'vitest'
import { Pool } from 'pg'
import { mkdtempSync, cpSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import { randomUUID, randomBytes } from 'node:crypto'
const native = createRequire(import.meta.url)
const { prepare, migrationsFolder } = native('../apps/api/dist/migrate')
const { buildApp } = native('../apps/api/dist/app')
const { digest, encodePassword } = native('../apps/api/dist/password')
const connectionString = process.env.TEST_DATABASE_URL
if (!connectionString || new URL(connectionString).pathname != '/argus_test')
  throw Error('Set TEST_DATABASE_URL to an empty disposable argus_test database.')
const db = new Pool({ connectionString })
const legacyNote = randomUUID(),
  legacyThread = randomUUID()
const password = randomBytes(18).toString('hex')
const origin = 'http://127.0.0.1:18128'
let app: any, url: string, ownerId: string, otherId: string
const call = (path: string, cookie = '', body?: object, from = origin) =>
  fetch(url + '/api/' + path, {
    method: body ? 'POST' : 'GET',
    headers: { cookie, origin: from, 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  })
async function auth(login = 'bruno') {
  const response = await call('login', '', { login, password })
  expect(response.status).toBe(201)
  const cookie = response.headers.get('set-cookie')!
  expect(cookie).toMatch(/HttpOnly/)
  expect(cookie).toMatch(/SameSite=Strict/)
  return cookie.split(';')[0]
}
beforeAll(async () => {
  if ((await db.query("select to_regclass('owners') as name")).rows[0].name)
    throw Error('Use a fresh test database.')
  const hash = await encodePassword(password)
  const dir = mkdtempSync(join(tmpdir(), 'argus-test-'))
  try {
    cpSync(migrationsFolder, dir, { recursive: true })
    const f = join(dir, 'meta/_journal.json')
    const journal = JSON.parse(readFileSync(f, 'utf8'))
    journal.entries = journal.entries.slice(0, 2)
    writeFileSync(f, JSON.stringify(journal))
    await prepare(db, hash, dir)
    ownerId = (await db.query('select id from workspaces')).rows[0].id
    writeFileSync(
      f,
      JSON.stringify({
        ...journal,
        entries: JSON.parse(
          readFileSync(join(migrationsFolder, 'meta/_journal.json'), 'utf8')
        ).entries.slice(0, 3),
      })
    )
    await prepare(db, hash, dir)
    await db.query(
      "insert into documents(workspace,id,kind,title,plain) values($1,$2,'Note','Legacy','Preserve my note')",
      [ownerId, legacyNote]
    )
    const topic = randomUUID()
    await db.query(
      "insert into nodes(workspace,id,kind,name,parent) select $1,$2,'topic','Notes',id from nodes where system_key='Research' and workspace=$1",
      [ownerId, topic]
    )
    await db.query(
      "insert into nodes(workspace,id,kind,name,parent) values($1,$2,'thread','Legacy thread',$3)",
      [ownerId, legacyThread, topic]
    )
    await db.query('insert into memberships(workspace,document,thread) values($1,$2,$3)', [
      ownerId,
      legacyNote,
      legacyThread,
    ])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
  await prepare(db, hash)
  await prepare(db, await encodePassword('do not rotate on boot'))
  const extra = await db.query(
    "insert into owners(login,display_name,password_digest) values('other','Other',$1) returning id",
    [hash]
  )
  otherId = (
    await db.query("insert into workspaces(owner_id,name) values($1,'Other library') returning id", [
      extra.rows[0].id,
    ])
  ).rows[0].id
  app = await buildApp({ pool: db, origin, checkStorage: async () => true })
  await app.listen(0, '127.0.0.1')
  url = await app.getUrl()
})
afterAll(async () => {
  await app?.close()
  await db.end()
})
it('upgrades a populated schema exactly once and preserves ownership', async () => {
  expect((await db.query('select * from drizzle.__drizzle_migrations')).rowCount).toBe(9)
  expect((await db.query('select body from revisions')).rows[0].body.content[0].content[0].text).toBe(
    'Preserve my note'
  )
  expect((await db.query('select thread,document from memberships')).rows).toEqual([
    { thread: legacyThread, document: legacyNote },
  ])
  expect((await db.query('select * from owners')).rowCount).toBe(2)
  const cookie = await auth()
  expect((await (await call('session', cookie)).json()).workspaceId).toBe(ownerId)
  expect((await call('workspaces/' + ownerId, cookie)).status).toBe(200)
})
it('rejects a wrong password and cross-origin writes, has no registration', async () => {
  expect((await call('login', '', { login: 'bruno', password: 'wrong' })).status).toBe(401)
  expect((await call('login', '', { login: 'bruno', password }, 'https://example.org')).status).toBe(403)
  expect((await call('register', '', {})).status).toBe(404)
})
it('rejects absent credentials and isolates a second owner in both directions', async () => {
  expect((await call('workspaces/' + ownerId)).status).toBe(401)
  expect((await call('workspaces/' + otherId, await auth())).status).toBe(403)
  expect((await call('workspaces/' + ownerId, await auth('other'))).status).toBe(403)
})
it('does not accept a cookie after logout or expiry', async () => {
  const cookie = await auth()
  await call('logout', cookie, {})
  expect((await call('session', cookie)).status).toBe(401)
  const expired = await auth()
  await db.query('update sessions set expires_at=now() where token_digest=$1', [
    digest(expired.split('=')[1]),
  ])
  expect((await call('session', expired)).status).toBe(401)
})
it('revokes all owner sessions but preserves other owners', async () => {
  const a = await auth(),
    b = await auth(),
    c = await auth('other')
  await call('sessions/revoke-all', a, {})
  for (const token of [a, b]) expect((await call('session', token)).status).toBe(401)
  expect((await call('session', c)).status).toBe(200)
})
it('documents the routes in OpenAPI without model credentials', async () => {
  expect((await (await call('openapi.json')).json()).paths).toHaveProperty('/api/login')
  expect((await call('health')).status).toBe(200)
})
it('seeds exactly three permanent areas, moves a dated thread, preserves a shared page and rejects foreign memberships', async () => {
  const c = await auth(),
    other = await auth('other')
  const catalog = async () => (await call('library', c)).json()
  const action = async (op: string, data: object) => {
    const r = await call('library/' + op, c, data)
    const body = await r.json()
    expect(r.status, JSON.stringify(body)).toBe(201)
    return body.id
  }
  const nodes = (await catalog()).nodes.filter((n: any) => n.kind === 'area')
  expect(nodes.map((n: any) => n.name)).toEqual(['Newsletters', 'Research', 'Projects'])
  expect((await call('library/change-node', c, { id: nodes[0].id, archived: true })).status).toBe(400)
  const area = await action('add-node', { kind: 'area', name: 'Comics' })
  await action('change-node', { id: area, direction: -1 })
  await action('change-node', { id: area, name: 'Comics & books' })
  const topic = await action('add-node', { kind: 'topic', name: 'X-Men', parent: area })
  const second = await action('add-node', { kind: 'topic', name: 'Marvel', parent: area })
  const thread = await action('add-node', {
    kind: 'thread',
    name: 'Reading Guide',
    parent: topic,
    day: '2026-12-20',
  })
  const otherThread = await action('add-node', { kind: 'thread', name: 'Reading List', parent: topic })
  await action('change-node', { id: thread, parent: second })
  expect((await catalog()).nodes.find((n: any) => n.id === thread)).toMatchObject({
    parent: second,
    day: '2026-12-20',
  })
  const id = await action('create', {
    kind: 'Page',
    title: 'My guide',
    plain: 'Introduction',
    tags: ['Reading', 'reading'],
  })
  const first = (await catalog()).docs[0]
  for (const t of [thread, otherThread]) await action('file', { id, thread: t })
  await action('primary', { id, thread })
  await action('unlink', { id, thread })
  expect((await catalog()).memberships.filter((m: any) => m.document === id)).toMatchObject([
    { thread: otherThread, document: id, featured: false },
  ])
  expect((await catalog()).docs[0]).toMatchObject({ id, captured: first.captured, tags: ['reading'] })
  expect((await call('library/file', other, { id, thread })).status).toBe(404)
  await action('change-node', { id: area, archived: true })
  await action('change-node', { id: area, archived: false })
})
async function scenario() {
  const c = await auth(),
    other = await auth('other')
  async function req(endpoint: string, data?: object, code = data ? 201 : 200, cookie = c) {
    const r = await call('library/' + endpoint, cookie, data)
    const result = await r.json()
    expect(r.status, JSON.stringify(result).slice(0, 160)).toBe(code)
    return result
  }
  const { id } = await req('create', {
    kind: 'Page',
    title: 'X-Men ' + randomUUID(),
    plain: 'Initial value',
    tags: ['x-men'],
  })
  const initial = await req('doc/' + id)
  const draft = { id, draft: randomUUID(), base: 1, seq: 1, schema: 1, body: initial.rev.body }
  return { c, other, id, req, draft }
}
it('rejects unknown schema, unsafe links, duplicate IDs and competing publications without losing either draft', async () => {
  const { c, other, id, req, draft } = await scenario()
  const block = draft.body.content[0]
  for (const body of [
    [{ type: 'unsupported' }],
    [block, block],
    [
      {
        ...block,
        content: [
          { type: 'text', text: 'x', marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }] },
        ],
      },
    ],
  ])
    await req('save', { ...draft, body: { type: 'doc', content: body } }, 400)
  await req('save', { ...draft, schema: 2 }, 400)
  await req('doc/' + id, undefined, 404, other)
  await req('save', draft, 404, other)
  await req('save', draft)
  await req('save', draft, 409)
  const copy = { ...draft, draft: randomUUID(), body: structuredClone(draft.body) }
  copy.body.content[0].content[0].text = 'Other version'
  await req('save', copy)
  const res = await Promise.all([draft, copy].map((x) => call('library/publish', c, x)))
  expect(res.map((x) => x.status).sort()).toEqual([201, 409])
  const info = await req('doc/' + id)
  expect(info.head).toBe(2)
  expect(info.drafts).toHaveLength(1)
  expect(info.drafts[0].body).not.toEqual(info.rev.body)
  expect(info.rev.body.content[0].attrs.id).toBe(block.attrs.id)
  await expect(
    db.query('update revisions set label=$1 where document=$2', ['Edited', id])
  ).rejects.toThrow('immutable')
})
it.runIf(process.env.M2_PRIVATE_TEST === '1')(
  'protects files, rejects mismatched bytes and keeps a removed original for history',
  async () => {
    const { c, other, id, req, draft } = await scenario()
    const { prepareBucket, storageClient } = native('../apps/api/dist/storage')
    await prepareBucket(storageClient())
    const data = Buffer.from('%PDF-1.4\n%%EOF').toString('base64')
    await req('upload', { id, name: 'unsafe.png', mime: 'image/png', data }, 400)
    await req(
      'upload',
      {
        id,
        name: 'oversize.pdf',
        mime: 'application/pdf',
        data: Buffer.alloc(8388609).toString('base64'),
      },
      400
    )
    const attrs = await req('upload', { id, name: 'test.pdf', mime: 'application/pdf', data })
    const file = 'library/files/' + attrs.file
    for (const [cookie, code] of [
      [other, 404],
      ['', 401],
    ] as const)
      expect((await call(file, cookie)).status).toBe(code)
    const rich = {
      ...draft,
      body: { type: 'doc', content: [{ type: 'media', attrs: { ...attrs, id: randomUUID() } }] },
    }
    await req('save', rich)
    await req('publish', rich)
    const next = { ...draft, draft: randomUUID(), base: 2 }
    await req('save', next)
    await req('publish', next)
    expect((await req('doc/' + id + '?rev=2')).rev.body.content[0].attrs.file).toBe(attrs.file)
    expect(Buffer.from(await (await call(file, c)).arrayBuffer()).toString('base64')).toBe(data)
  }
)
it('rejects stale autosaves even if a second tab increments its sequence faster', async () => {
  const { req, draft, id } = await scenario()
  await req('save', draft)
  await req('save', { ...draft, seq: 3, previous: 1 })
  await req('save', { ...draft, seq: 12, previous: 1 }, 409)
  expect((await req('doc/' + id)).drafts[0].seq).toBe(3)
})
it('forks, rejects, blocks stale approval, reviews against head, approves and restores as a fresh immutable version', async () => {
  const { id, req, draft } = await scenario()
  const d2 = { ...draft, draft: randomUUID() }
  for (const d of [draft, d2]) {
    await req('save', d)
    await req('propose', { ...d, label: 'Reorder' })
  }
  await req('reject', d2)
  await req('approve', d2, 404)
  const d3 = { ...draft, draft: randomUUID() }
  await req('save', d3)
  await req('publish', d3)
  await req('approve', draft, 409)
  await req('rebase', { ...draft, reviewed: 1 }, 409)
  const copy = await req('rebase', { ...draft, reviewed: 2 })
  const ready = { id, draft: copy.id, seq: copy.seq, base: copy.base }
  await req('propose', { ...ready, label: 'Reviewed proposal' })
  await req('approve', ready)
  expect((await req('doc/' + id)).rev.label).toBe('Reviewed proposal')
  const original = await req('doc/' + id + '?rev=1')
  await req('restore', { id, base: 2, version: 1 }, 409)
  await req('restore', { id, base: 3, version: 1 })
  const now = await req('doc/' + id)
  expect(now.history).toHaveLength(4)
  expect(now.rev.id).not.toBe(original.rev.id)
  expect(now.rev.body).toEqual(original.rev.body)
  expect((await req('doc/' + id + '?rev=1')).rev.id).toBe(original.rev.id)
})
it('indexes current text only and scopes phrase hits to owner, area, topic, date, tag, type and stable heading', async () => {
  const { req, id, draft, other } = await scenario()
  const area = (await req('add-node', { kind: 'area', name: 'Discovery' })).id
  const topic = (await req('add-node', { kind: 'topic', name: 'Continuity', parent: area })).id
  const thread = (await req('add-node', { kind: 'thread', name: 'Guide', parent: topic })).id
  await req('file', { id, thread })
  const anchor = randomUUID()
  draft.body.content.unshift({
    type: 'heading',
    attrs: { id: anchor, level: 2 },
    content: [{ type: 'text', text: 'Chapter 12' }],
  })
  const block = draft.body.content[1]
  block.content[0].text = 'A secret cobalt sentinel protocol.'
  await req('save', draft)
  await req('publish', draft)
  const q = 'search?q=' + encodeURIComponent('"cobalt sentinel"')
  for (const folder of [area, topic, thread]) {
    const rows = await req(
      q + '&tag=x-men&kind=Page&folder=' + folder + '&from=2000-01-01&to=2222-12-31'
    )
    expect(rows).toMatchObject([{ id, anchor, heading: 'Chapter 12' }])
    expect(rows[0].excerpt).toContain('cobalt')
  }
  for (const f of ['&kind=Note', '&tag=wrong', '&folder=inbox', '&to=2001-01-01'])
    expect(await req(q + f)).toHaveLength(0)
  expect(await req(q, undefined, 200, other)).toEqual([])
  block.content[0].text = 'New content'
  const next = { ...draft, draft: randomUUID(), base: 2 }
  await req('save', next)
  await req('publish', next)
  expect(await req(q)).toEqual([])
})
it('resolves outgoing links and backlinks with a pinned section, hides archived and foreign targets', async () => {
  const { req, id, other } = await scenario(),
    b = await scenario()
  const anchor = b.draft.body.content[0].attrs.id
  await req('relate', { id, kind: 'References', target: b.id })
  await req('relate', { id, kind: 'Cites', target: b.id, version: 1, anchor })
  await req('relate', { id, kind: 'Cites', target: b.id, version: 1, anchor: randomUUID() }, 400)
  await req('relate', { id, kind: 'References', target: b.id }, 404, other)
  await req('save', b.draft)
  await req('publish', b.draft)
  expect((await req('doc/' + id)).links).toMatchObject([{ version: 1, anchor }, { version: null }])
  expect((await req('doc/' + b.id)).links.every((l: any) => l.incoming)).toBe(true)
  await req('archive', { id: b.id, archived: true })
  expect((await req('doc/' + id)).links).toEqual([])
  await req('doc/' + b.id + '?rev=1', undefined, 404)
  await req('archive', { id: b.id, archived: false })
  expect((await req('doc/' + id)).links).toHaveLength(2)
})
it('denies former session access to documents, citations, search and draft actions', async () => {
  const { req, id, draft, c } = await scenario()
  await call('logout', c, {})
  await req('doc/' + id + '?rev=1', undefined, 401)
  await req('search?q=Initial', undefined, 401)
  await req('save', draft, 401)
  await req('relate', { id, target: legacyNote, kind: 'References' }, 401)
})

async function planning() {
  const cookie = await auth(),
    other = await auth('other')
  const req = async (path: string, body?: any, status = body ? 201 : 200, session = cookie) => {
    const response = await call('planning' + (path ? '/' + path : ''), session, body)
    const result = await response.json()
    expect(response.status, path + ' ' + (result?.message || '')).toBe(status)
    return result
  }
  const blueprint = {
    name: 'Pilot ' + randomUUID(),
    domain: 'Reading',
    summary: 'Synthetic planning pilot',
    links: [],
    docs: [legacyNote],
  }
  const sprint = {
    id: randomUUID(),
    name: 'Preparation',
    start: '2026-12-02',
    end: '2026-12-24',
    spec: 'Collect references',
    goal: 'Publish the list',
    requirements: ['Trace each issue'],
    milestone: '',
  }
  const makeItem = (name: string) => ({
    id: randomUUID(),
    name,
    criteria: ['Check citations'],
    spec: 'Read and summarize',
    tasks: ['Read', 'Summarize'],
    sprint: sprint.id,
    due: '',
    labels: ['guide'],
    dependencies: [] as string[],
  })
  const scope = {
    sprints: [sprint],
    milestones: [],
    plans: [] as string[],
    items: Array.from({ length: 4 }, (_, i) => makeItem('Guide ' + i)),
  }
  const propose = (data: any = {}, code = 201) =>
    req('propose', { scope, blueprint, reason: 'Reading order', ...data }, code)
  const approve = (proposal: string, code = 201) => req('approve', { proposal, reason: 'Checked' }, code)
  return { cookie, other, req, blueprint, sprint, scope, propose, approve, makeItem }
}
it('M3 traces two exact passages through plan editions and guards domains and document access', async () => {
  const { req, other, blueprint, cookie } = await planning()
  const source = await (await call('library/doc/' + legacyNote, cookie)).json()
  const anchor = source.rev.body.content[0].attrs.id
  const first = { document: legacyNote, version: 1, anchor }
  const doc = await (
    await call('library/create', cookie, {
      kind: 'Page',
      title: 'Second source',
      plain: 'Clean passage',
      tags: [],
    })
  ).json()
  const second = await (await call('library/doc/' + doc.id, cookie)).json()
  const standalone = await req('idea', { title: 'Personal', note: 'Standalone', pins: [] })
  const linked = await req('idea', {
    title: 'With evidence',
    note: 'Pinned',
    pins: [first, { document: doc.id, version: 1, anchor: second.rev.body.content[0].attrs.id }],
  })
  await req('idea', { title: 'Invalid', note: '', pins: [first] }, 404, other)
  const fields = Object.fromEntries(
    [
      'Title',
      'Goal',
      'Scope',
      'Exclusions',
      'Requirements',
      'Risks',
      'Alternatives',
      'Dependencies',
      'Success measures',
    ].map((k) => [k, 'Synthetic ' + k])
  )
  const plan = await req('plan', { fields, ideas: [linked.id, standalone.id] })
  const edition = {
    fields: { ...fields, Goal: 'New goal' },
    ideas: [linked.id, standalone.id],
    base: plan.id,
    plan: plan.plan,
  }
  await req('plan', edition)
  await req('plan', edition, 409)
  const data = await req('')
  expect(data.plans.filter((x: any) => x.plan === plan.plan)).toHaveLength(2)
  expect(data.ideas.find((i: any) => i.id === linked.id).pins.map((p: any) => p.excerpt)).toEqual([
    'Preserve my note',
    'Clean passage',
  ])
  for (const domain of ['Reading', 'Software', 'Certification', 'Finance', 'Research'])
    await req('project', { ...blueprint, domain })
  await req(
    'project',
    { ...blueprint, links: [{ kind: 'Repository', url: 'https://github.com/example/app' }] },
    400
  )
  for (const url of [
    'https://user:password@host/repo',
    'https://host/path?token=private',
    'javascript:fake',
  ])
    await req('project', { ...blueprint, domain: 'Software', links: [{ kind: 'Repository', url }] }, 400)
  await req('project', { ...blueprint, summary: 'password=synthetic' }, 400)
  await req('project', blueprint, 400, other)
  await call('library/archive', cookie, { id: doc.id, archived: true })
  expect((await req('')).ideas.find((i: any) => i.id === linked.id).pins).toHaveLength(1)
})
it('M3 rejection reuses the draft, concurrent retry is idempotent and only one competing proposal wins', async () => {
  const { req, blueprint, propose, approve, scope, other, cookie } = await planning()
  const draft = await propose()
  await req('reject', { proposal: draft.id, reason: 'Needs work' })
  await approve(draft.id, 409)
  expect((await req('')).projects.some((p: any) => p.name === blueprint.name)).toBe(false)
  const proposal = await propose({ draft: draft.draft, previous: draft.id })
  const [a, b] = await Promise.all([approve(proposal.id), approve(proposal.id)])
  expect(a).toEqual(b)
  const registered = (await req('')).folders.filter((f: any) => f.project === a.project)
  expect(registered).toHaveLength(1)
  expect(registered[0].threads.flatMap((t: any) => t.docs)).toEqual(blueprint.docs)
  const changes = { project: a.project, base: a.id }
  scope.items[0].name = 'Alternative A'
  const x = await propose(changes)
  scope.items[0].name = 'Alternative B'
  const y = await propose(changes)
  const results = await Promise.all(
    [x, y].map(async (p) => {
      const res = await call('planning/approve', cookie, { proposal: p.id, reason: 'Race' })
      return { p, status: res.status }
    })
  )
  expect(results.map((r) => r.status).sort()).toEqual([201, 409])
  const after = await req('')
  expect(after.roadmaps.filter((r: any) => r.project === a.project)).toHaveLength(2)
  expect(
    after.decisions.some((d: any) => d.proposal === results.find((r) => r.status === 409)!.p.id)
  ).toBe(false)
  await req('export/' + a.id, undefined, 404, other)
  await req('export/' + a.id, undefined, 401, '')
  await req('views?project=' + a.project, undefined, 404, other)
  await req('approve', { proposal: x.id, reason: 'Foreign' }, 404, other)
  expect((await req('', undefined, 200, other)).projects).toEqual([])
})
it('M3 guards invalid dates, duplicate IDs, self, cyclic and external dependencies, completion and stale moves', async () => {
  const { req, scope, sprint, propose, approve } = await planning()
  sprint.end = '2026-11-31'
  await propose({}, 400)
  sprint.end = '2026-11-15'
  await propose({}, 400)
  sprint.end = '2026-12-31'
  const [a, b] = scope.items
  scope.items.push(a)
  await propose({}, 400)
  scope.items.pop()
  for (const id of [randomUUID(), a.id]) {
    a.dependencies = [id]
    await propose({}, 400)
  }
  a.dependencies = [b.id]
  b.dependencies = [a.id]
  await propose({}, 400)
  b.dependencies = []
  const pub = await approve((await propose()).id)
  const cmd = { road: pub.id, item: a.id, project: pub.project, seq: 0, action: 'Status' }
  await req('activity', { ...cmd, status: 'Done' }, 400)
  await req('activity', { ...cmd, status: 'In Progress' })
  await req('activity', { ...cmd, status: 'In Progress' }, 409)
  await req('activity', { ...cmd, status: 'Review', seq: 1 })
  const close = { ...cmd, status: 'Done', seq: 2, confirmed: true, note: 'Check complete' }
  await req('activity', close, 400)
  await req('activity', { ...cmd, item: b.id, action: 'Block', note: 'Waiting on source' })
  expect((await req('views?project=' + pub.project + '&metric=blocked')).map((x: any) => x.id)).toEqual([
    b.id,
  ])
  await req('activity', { ...cmd, item: b.id, action: 'Unblock', note: 'Arrived', seq: 1 })
  expect((await req('')).events.filter((e: any) => e.item === b.id)).toHaveLength(2)
})
it('M3 T03 reproduces 2/4 → 1/5, retains proof, stable IDs and exact approved snapshots', async () => {
  const { req, scope, sprint, propose, approve, makeItem } = await planning()
  const pub = await approve((await propose()).id)
  const counts = async (road = '') =>
    (await req('views?level=Sprints&project=' + pub.project + (road ? '&road=' + road : ''))).find(
      (x: any) => x.id === sprint.id
    )
  for (const i of scope.items.slice(0, 2)) {
    const base = { project: pub.project, road: pub.id, item: i.id, action: 'Status' }
    await req('activity', { ...base, seq: 0, status: 'In Progress' })
    await req('activity', { ...base, seq: 1, status: 'Review' })
    await req('activity', { ...base, seq: 2, status: 'Done' }, 400)
    await req('activity', { ...base, seq: 2, status: 'Done', confirmed: true, note: 'Original proof' })
  }
  expect(await counts()).toMatchObject({ done: 2, total: 4, version: 1 })
  const original = await req('export/' + pub.id)
  scope.items[0].criteria.push('Verify one extra source')
  scope.items.push(makeItem('New item'), { ...makeItem('Unscheduled'), sprint: '' })
  const change = await propose({ project: pub.project, base: pub.id })
  expect(await counts()).toMatchObject({ done: 2, total: 4 })
  const next = await approve(change.id)
  expect(await counts()).toMatchObject({ done: 1, total: 5, review: 1, version: 2 })
  expect(await counts(pub.id)).toMatchObject({ done: 2, total: 4 })
  expect(await req('export/' + pub.id)).toEqual(original)
  const updated = await req('export/' + next.id)
  expect(updated.roadmap.predecessor).toBe(pub.id)
  expect(updated.roadmap.scope.items[0].specId).not.toBe(original.roadmap.scope.items[0].specId)
  expect(updated.roadmap.scope.items[1].specId).toBe(original.roadmap.scope.items[1].specId)
  const ev = (await req('')).events.filter((e: any) => e.item === scope.items[0].id)
  expect(ev[1].state.proof).toBe('Original proof')
  await req('activity', {
    project: pub.project,
    road: next.id,
    item: scope.items[0].id,
    seq: ev[0].seq,
    action: 'Status',
    status: 'Done',
    note: 'New evidence',
    confirmed: true,
  })
  expect(await counts()).toMatchObject({ done: 2, total: 5, version: 2 })
  expect(await req('export/' + next.id)).toEqual(updated)
})
it('M3 fails the first publication after project insertion and rolls the entire decision back', async () => {
  const { propose, approve, req, blueprint } = await planning()
  const p = await propose()
  await db.query(`create function fail_roadmap_test() returns trigger language plpgsql as $$
 begin raise unique_violation using message='synthetic publication fault';end $$;
 create trigger publish_fault before insert on roadmaps for each row execute function fail_roadmap_test()`)
  try {
    await approve(p.id, 409)
  } finally {
    await db.query('drop trigger publish_fault on roadmaps; drop function fail_roadmap_test()')
  }
  const failed = await req('')
  expect(failed.projects.some((x: any) => x.name === blueprint.name)).toBe(false)
  expect(failed.decisions.some((x: any) => x.proposal === p.id)).toBe(false)
  expect(failed.roadmaps.some((x: any) => x.proposal === p.id)).toBe(false)
  const pub = await approve(p.id)
  expect(pub.version).toBe(1)
  await expect(
    db.query("update roadmaps set reason='Overwrite' where id=$1", [pub.id])
  ).rejects.toThrow()
  await expect(db.query('delete from decisions where proposal=$1', [p.id])).rejects.toThrow()
})
it('M3 attaches two plan editions and references, keeps commitments separate and validates the research return path', async () => {
  const { req, scope, sprint, blueprint, propose, approve } = await planning()
  const software = {
    ...blueprint,
    domain: 'Software',
    links: [
      { kind: 'Repository', url: 'https://example.org/library.git' },
      { kind: 'Infrastructure', url: 'https://example.org/local' },
    ],
  }
  const project = await req('project', software)
  const ideas = [(await req('idea', { title: 'Shared', note: 'One source', pins: [] })).id]
  for (const title of ['First plan', 'Second plan']) {
    const fields = Object.fromEntries(
      [
        'Title',
        'Goal',
        'Scope',
        'Exclusions',
        'Requirements',
        'Risks',
        'Alternatives',
        'Dependencies',
        'Success measures',
      ].map((k) => [k, title + ' ' + k])
    )
    scope.plans.push((await req('plan', { fields, ideas })).id)
  }
  const baseline = await approve((await propose({ project: project.id })).id)
  const snap = await req('export/' + baseline.id)
  expect(snap.plans).toHaveLength(2)
  expect(snap.ideas).toHaveLength(1)
  expect(snap.project).toMatchObject(software)
  const forecast = {
    project: project.id,
    road: baseline.id,
    action: 'Forecast',
    item: scope.items[0].id,
    seq: 0,
    date: '2027-01-01',
  }
  await req('activity', forecast)
  await req('activity', { ...forecast, seq: 1, action: 'Evidence', note: 'Local trial' })
  expect(await req('export/' + baseline.id)).toEqual(snap)
  const second = { ...sprint, id: randomUUID(), name: 'Later work' }
  scope.sprints.push(second)
  sprint.requirements = ['Revised deliverable']
  scope.items[0].sprint = second.id
  const pending = await propose({ project: project.id, base: baseline.id })
  await req('reject', { proposal: pending.id, reason: 'Later' })
  expect(await req('export/' + baseline.id)).toEqual(snap)
  const revised = await propose({
    project: project.id,
    base: baseline.id,
    previous: pending.id,
    draft: pending.draft,
  })
  const pub = await approve(revised.id)
  await req('activity', { ...forecast, seq: 2 }, 409)
  const approved = (await req('export/' + pub.id)).roadmap.scope
  expect(approved.sprints[0].specId).not.toBe(snap.roadmap.scope.sprints[0].specId)
  expect(approved.items[0]).toMatchObject({
    id: forecast.item,
    specId: snap.roadmap.scope.items[0].specId,
    sprint: second.id,
  })
  const study = await planning()
  const [a, b] = study.scope.items
  a.dependencies.push(b.id)
  const research = await study.approve(
    (await study.propose({ blueprint: { ...study.blueprint, domain: 'Research' } })).id
  )
  const progress = (item: string, seq: number, status: string) =>
    req('activity', {
      item,
      project: research.project,
      road: research.id,
      action: 'Status',
      seq,
      status,
      confirmed: true,
      note: 'Owner evidence',
    })
  for (const item of [b, a]) {
    await progress(item.id, 0, 'Researching')
    await progress(item.id, 1, 'Reviewing')
    await progress(item.id, 2, 'Completed')
  }
  await progress(b.id, 3, 'Reviewing')
  const review = await req('views?project=' + research.project + '&metric=review')
  expect(review.map((r: any) => r.id)).toEqual([a.id])
  expect(await req('views?project=' + research.project + '&metric=accepted')).toHaveLength(0)
})
it('projects own protected topics by ID. Filing, moving, archive and unlink preserve other links', async () => {
  const { cookie, other, req, blueprint } = await planning()
  const lib = async (op: string, body?: object, code = body ? 201 : 200, session = cookie) => {
    const res = await call('library' + (op ? '/' + op : ''), session, body)
    expect(res.status, op).toBe(code)
    return res.json()
  }
  const name = 'Book club '.repeat(15).trim()
  const create = (title: string, thread?: string) =>
    lib('create', { title, kind: 'Page', plain: 'Same text', tags: ['roadmap'], thread })
  const { id } = await create(name)
  const { id: unrelated } = await create(name)
  const a = (await req('project', { ...blueprint, name, docs: [id] })).id
  const b = (await req('project', { ...blueprint, name, domain: 'Business', docs: [id] })).id
  const data = await req('')
  const folder = (project: string) => data.folders.find((f: any) => f.project === project)
  const docs = async (project: string) =>
    (await req('')).projects.find((p: any) => p.id === project).docs
  expect(folder(a).topic).not.toBe(folder(b).topic)
  expect(folder(a).threads.map((t: any) => t.name)).toEqual([
    'Roadmap',
    'Specs & notes',
    'History',
    'Evidence',
  ])
  expect(folder(a).threads[0].docs).toEqual([id])
  const [road, specs, history, evidence] = folder(a).threads.map((t: any) => t.id)
  const nodes = (await lib('')).nodes
  const root = nodes.find((n: any) => n.system_key === 'Projects').id
  const topic = folder(a).topic
  expect(nodes.filter((n: any) => n.parent === root)).toHaveLength(data.projects.length)
  const personal = (await lib('add-node', { kind: 'area', name: 'Projetos de software' })).id
  const manual = (await lib('add-node', { kind: 'topic', name: 'Book club', parent: personal })).id
  await lib('add-node', { kind: 'topic', name, parent: root }, 400)
  await lib('add-node', { kind: 'thread', name: 'Manual', parent: topic }, 400)
  for (const change of [
    { id: root, name: 'Alias' },
    { id: root, archived: true },
    { id: topic, name: 'Impostor' },
    { id: topic, parent: personal },
    { id: road, name: 'Alias' },
    { id: manual, parent: root },
    { id: legacyThread, parent: topic },
    { id: road, parent: manual },
  ])
    await lib('change-node', change, 400)
  expect(await docs(a)).toEqual([id])
  const doc = (await create('Placed at creation', specs)).id
  expect(await docs(a)).toEqual([id, doc])
  await lib('file', { id: doc, thread: legacyThread })
  const link = { project: a, id: legacyNote, thread: history }
  await Promise.all([req('brief', link), req('brief', link)])
  await req('brief', link, 401, '')
  await req('brief', link, 404, other)
  await req('brief', { ...link, project: b }, 400)
  await req('brief', { ...link, thread: legacyThread }, 400)
  const foreign = (
    await lib('create', { title: 'Private', plain: '', tags: [], kind: 'Page' }, 201, other)
  ).id
  await req('brief', { ...link, id: foreign }, 404)
  expect((await docs(a)).filter((x: string) => x === legacyNote)).toHaveLength(1)
  await lib('file', { id, thread: specs }, 409)
  const move = { project: a, id, from: road, thread: evidence }
  await req('brief', move)
  await req('brief', move)
  await req('brief', { ...move, thread: history }, 409)
  await lib('unlink', { id, thread: road })
  await lib('archive', { id, archived: true })
  expect(await docs(a)).not.toContain(id)
  expect(await docs(b)).not.toContain(id)
  expect((await lib('')).memberships.some((m: any) => m.document === id)).toBe(false)
  await req('brief', move, 404)
  await lib('archive', { id, archived: false })
  expect(await docs(b)).toEqual([id])
  expect((await lib('')).memberships.filter((m: any) => m.document === id)).toHaveLength(2)
  await req('brief', { project: a, id, from: evidence })
  await req('brief', { project: a, id, from: evidence })
  expect(await docs(a)).not.toContain(id)
  expect(await docs(b)).toEqual([id])
  await lib('unlink', { id: doc, thread: specs })
  expect(await docs(a)).toEqual([legacyNote])
  expect((await lib('')).memberships.filter((m: any) => m.document === doc)).toMatchObject([
    { thread: legacyThread },
  ])
  await lib('file', { id: unrelated, thread: history })
  expect(await docs(a)).toContain(unrelated)
  expect((await lib('doc/' + id)).rev.version).toBe(1)
  expect((await db.query('select docs from projects where id=$1', [a])).rows[0].docs).toEqual([id])
  expect((await req('', undefined, 200, other)).folders).toHaveLength(0)
})
it('Home is private, shows current published heads and uses approved scope only', async () => {
  const { cookie, other, req, propose, approve } = await planning()
  expect((await call('home')).status).toBe(401)
  const dashboard = async () => (await call('home', cookie)).json()
  const draft = await propose()
  const before = await dashboard()
  const road = await approve(draft.id)
  const after = await dashboard()
  expect(after.counts.projects).toBe(before.counts.projects + 1)
  const first = after.projects.find((p: any) => p.id === road.project)
  const row = (await req('views?level=Projects&project=' + road.project))[0]
  expect(first).toMatchObject({
    total: row.total,
    done: row.done,
    review: row.review,
    blocked: row.blocked,
  })
  const privateHome = await (await call('home', other)).json()
  expect(privateHome.counts.projects).toBe(0)
  expect(privateHome.projects).toEqual([])
  const { id } = await (
    await call('library/create', cookie, { title: 'Recent', kind: 'Note', tags: [], plain: 'Private' })
  ).json()
  const home = await dashboard()
  expect(home.recent[0]).toMatchObject({ id, head: 1 })
  expect(home.recent[0]).not.toHaveProperty('plain')
  expect(home.counts.inbox).toBe(after.counts.inbox + 1)
  await call('library/archive', cookie, { id, archived: true })
  expect((await dashboard()).recent.some((d: any) => d.id === id)).toBe(false)
})
