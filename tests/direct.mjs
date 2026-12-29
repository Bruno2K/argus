// Disposable fixture only. No secret material or response payloads in logs.
import assert from 'node:assert/strict'
import { randomUUID as uid } from 'node:crypto'
import { spawn, spawnSync } from 'node:child_process'
import { createInterface } from 'node:readline'
const origin = 'http://127.0.0.1:18238'
let cookie
async function send(path, b, expected, grant) {
  const r = await fetch(origin + '/api/' + path, {
    redirect: 'error',
    method: b ? 'POST' : 'GET',
    headers: {
      'content-type': 'application/json',
      ...(grant ? { authorization: 'Bearer ' + grant.token } : { origin, cookie: cookie ?? '' }),
    },
    body: JSON.stringify(b),
  })
  if (path === 'login') cookie = r.headers.get('set-cookie')?.split(';')[0]
  assert.equal(r.status, expected ?? (b ? 201 : 200), path + ' returned ' + r.status)
  return r.json()
}
assert(process.env.SAMPLE_PASSWORD)
await send('login', { login: 'bruno', password: process.env.SAMPLE_PASSWORD })
const owner = (op, b, status) => send('assistant/' + op, b, status)
const full = [
  'planning',
  'organize',
  'history',
  'documents',
  'commit',
  'upload',
  'download',
  'projects',
  'ideas',
  'plans',
  'roadmaps',
  'progress',
  'suggestions',
]
const grant = (capabilities, folders = [], documents = [], status) =>
  owner(
    'issue',
    {
      label: 'Synthetic operator',
      permission: 'read',
      capabilities,
      whole: !folders.length && !documents.length,
      documents,
      folders,
    },
    status
  )
const g = await grant(full),
  ro = await grant([])
const call = (op, b = {}, code = 200, key = g) => send('client/' + op, b, code, key)
const write = (op, b, code, key) => call(op, { requestId: uid(), ...b }, code, key)
const folder = async (id, key) => (await call('folders', { id }, 200, key)).items[0]
const add = async (kind, name, parent) => (await write('folder_create', { kind, name, parent })).id
const area = await add('collection', 'Operator desk'),
  alt = await add('collection', 'Private area')
const topic = await add('topic', 'Working notes', area),
  thread = await add('thread', 'Alpha', topic)
const other = await add('topic', 'Second', area),
  otherThread = await add('thread', 'Beta', other)
const narrow = await grant(['organize', 'documents'], [area])
await grant(['planning', 'projects'], [area], [], 400)
const move = async (id, parent, name) =>
  write('folder_update', { id, parent, name, stamp: (await folder(id)).stamp })
await move(thread, other, 'Moved thread')
await move(other, alt, 'Second topic')
assert.equal(await folder(thread, narrow), undefined)
await write('folder_update', { id: topic, parent: alt, stamp: (await folder(topic)).stamp }, 404, narrow)
await move(other, area, 'Restored')
const staleFolder = await folder(area)
await move(area, undefined, 'Operator library')
await write('folder_update', { id: area, name: 'stale', stamp: staleFolder.stamp }, 409)
const fixed = (await call('folders', { kind: 'collection', q: 'Projects' })).items.find(
  (x) => x.protected
)
await write('folder_update', { id: fixed.id, name: 'Unsafe', stamp: fixed.stamp }, 400)
await write('folder_create', { kind: 'collection', name: 'No' }, 403, ro)
await write('folder_create', { kind: 'collection', name: 'No' }, 403, narrow)
const create = {
  requestId: uid(),
  kind: 'Page',
  title: 'Operator record',
  thread,
  plain: 'Source',
  tags: [],
}
const { id: document } = await write('document_create', create, 200, narrow)
assert.equal((await write('document_create', create, 200, narrow)).id, document)
await write('document_create', { ...create, title: 'Different' }, 409, narrow)
const get = (key = g) => call('document', { document }, 200, key)
const first = await get()
await write('document_update', { document, title: 'Revised title', tags: ['one'], stamp: first.stamp })
await write('document_update', { document, title: 'Race', stamp: first.stamp }, 409)
const place = async (action, to, from, project) =>
  write('placement', { document, stamp: (await get()).stamp, thread: to, action, from, project })
await place('move', otherThread, thread)
await place('link', thread)
await place('unlink', otherThread)
assert.equal((await get()).threads[0].thread, thread)
const restricted = await grant([], [], [document])
assert.equal((await get(restricted)).threads.length, 0)
await call('portfolio', { entity: 'projects' }, 403, restricted)
await call('read', { document: uid() }, 404, g)
await call('issue', {}, 400, g)
await write('document_update', { document, title: 'No', stamp: first.stamp }, 403, ro)
console.log(
  'PASS workspace future resources, scoped tree and moves, protected nodes, no authority escalation, read-only denial, placement, concurrency and replay'
)
const base = first.head
const png =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+y5noAAAAASUVORK5CYII='
const up = { document, base, name: 'sample.png', mime: 'image/png', data: png }
await write('upload', { ...up, data: 'aW52YWxpZA==' }, 400)
await write('upload', up, 403, narrow)
const file = await write('upload', up)
const { file: id, name, mime } = file
const body = {
  type: 'doc',
  content: [...first.body.content, { type: 'media', attrs: { id: uid(), file: id, name, mime } }],
}
const change = { document, base, body, submit: false, label: 'First version' }
const draft = await write('draft', change)
assert.equal((await call('document', { document, draft: draft.id })).draft.seq, 1)
await write('draft', { ...change, draft: draft.id, seq: 2 }, 409)
const submitted = await write('draft', { ...change, draft: draft.id, seq: 1, submit: true })
assert.equal((await get()).head, base)
await send('library/approve', { draft: draft.id, id: document, seq: submitted.seq, base })
const latest = await get()
assert.equal(latest.head, base + 1)
assert.equal((await call('document', { document, version: base })).body.content.length, 1)
await call('document', { document, version: base }, 403, restricted)
await write('draft', change, 409)
const link = latest.attachments[0].link.slice(5)
assert.equal((await send(link, undefined, 200, g)).data, png)
await send(link, undefined, 403, restricted)
await call('download', { document, version: latest.head, file: uid() }, 403)
const doomed = await grant(['documents'], [], [document])
const pending = await write(
  'draft',
  { ...change, base: latest.head, body: first.body, submit: true },
  200,
  doomed
)
await owner('revoke', { id: doomed.id })
await send('library/approve', { draft: pending.id, id: document, base: latest.head, seq: 1 }, 403)
console.log(
  'PASS valid and invalid media, protected download, structured working draft, owner publication, revisions, revoked publication refusal'
)
const archive = {
  id: document,
  kind: 'document',
  stamp: latest.stamp,
  reason: 'Test reversible archive',
}
await write('archive', archive, 403)
const destructive = await grant(['archive'], [], [document])
const ticket = await write(
  'archive',
  { ...archive, stamp: (await get(destructive)).stamp },
  200,
  destructive
)
await get()
await owner('archive-decision', { id: ticket.id, action: 'approve' })
await call('document', { document }, 404)
await owner('archive-decision', { id: ticket.id, action: 'restore' })
await get()
console.log('PASS archive capability separate, explicit owner decision and recovery')
for (const size of ['desktop', 'tablet', 'phone']) {
  const { id } = await write('document_create', {
    ...create,
    requestId: uid(),
    title: 'Recover ' + size,
  })
  const a = await grant(['archive'], [], [id])
  const { stamp } = await call('document', { document: id }, 200, a)
  await write('archive', { ...archive, id, stamp }, 200, a)
}
const child = spawn(process.execPath, ['scripts/argus-mcp.mjs'], {
  env: { ...process.env, ARGUS_CLIENT_SECRET: g.token, ARGUS_TEST_PORT: '18238' },
  stdio: 'pipe',
})
const iter = createInterface({ input: child.stdout })[Symbol.asyncIterator]()
let n = 0
async function rpc(method, params = {}, notify = false) {
  child.stdin.write(
    JSON.stringify({ jsonrpc: '2.0', method, params, id: notify ? undefined : ++n }) + '\n'
  )
  if (notify) return
  const r = JSON.parse((await iter.next()).value)
  assert(r.id === n && r.result)
  return r.result
}
async function tool(name, args, denied = false) {
  const r = await rpc('tools/call', { name: 'argus_' + name, arguments: { requestId: uid(), ...args } })
  assert.equal(r.isError, denied, name + ' ' + (r.isError ? r.content[0].text : ''))
  if (!denied) return JSON.parse(r.content[0].text).data
}
try {
  await rpc('initialize', {
    protocolVersion: '2025-11-25',
    clientInfo: { name: 'Direct fixture', version: '1' },
    capabilities: {},
  })
  await rpc('notifications/initialized', {}, true)
  {
    const listed = (await rpc('tools/list')).tools
    assert.equal(listed.length, 36)
    assert.equal(new Set(listed.map((t) => t.name)).size, listed.length)
    assert(listed.find((x) => x.name === 'argus_document_commit').inputSchema.required.includes('base'))
    // A client can still read via A after the owner places a shared record in B.
    const hidden = await add('thread', 'Private thread', await add('topic', 'Hidden topic', alt))
    const shared = (await write('document_create', { ...create, title: 'Shared', requestId: uid() })).id
    const rights = ['documents', 'commit', 'upload', 'organize', 'archive', 'suggestions']
    await grant(['commit'], [area], [], 400)
    const a = await grant(rights, [area])
    const readShared = (key = g) => call('document', { document: shared }, 200, key)
    const original = await readShared(a)
    const rich = structuredClone(original.body)
    rich.content[0].content = [{ type: 'text', text: 'Direct edit', marks: [{ type: 'bold' }] }]
    const edit = { document: shared, base: original.head, body: rich, label: 'Direct version' }
    const suggestion = {
      kind: 'append',
      title: 'Proposed addition',
      text: 'Shared addition',
      rationale: 'Example',
      sources: [{ document: shared, version: edit.base, anchor: rich.content[0].attrs.id }],
    }
    const proposed = await write('propose', suggestion, 200, a)
    const forReview = await write('draft', { ...edit, submit: true }, 200, a)
    const request = { ...archive, id: shared, stamp: original.stamp }
    const pendingArchive = await write('archive', request, 200, a)
    const attach = async (key, action, to, code, from) =>
      write(
        'placement',
        { document: shared, stamp: (await readShared(key)).stamp, action, thread: to, from },
        code,
        key
      )
    await attach(g, 'link', hidden)
    const scoped = await readShared(a)
    assert.deepEqual(scoped, original)
    for (const [op, args] of [
      ['document_update', { document: shared, title: 'Denied', stamp: scoped.stamp }],
      ['document_update', { document: shared, tags: ['hidden'], stamp: scoped.stamp }],
      ['upload', { ...up, document: shared, base: edit.base }],
      ['document_commit', edit],
      ['draft', { ...edit, submit: false }],
      ['archive', request],
      ['propose', { ...suggestion, text: 'Different addition' }],
    ]) {
      const error = await write(op, args, 403, a)
      for (const term of [alt, hidden, 'Private area', 'Private thread'])
        assert(!JSON.stringify(error).includes(term))
    }
    await send('library/approve', { id: shared, draft: forReview.id, seq: 1, base: edit.base }, 403)
    await owner('approve', { id: proposed.id }, 403)
    await owner('archive-decision', { id: pendingArchive.id, action: 'approve' }, 403)
    for (const action of ['link', 'unlink', 'primary']) await attach(a, action, hidden, 404)
    await attach(a, 'move', otherThread, 404, hidden)
    await attach(a, 'move', hidden, 404, thread)
    await attach(a, 'link', otherThread)
    await attach(a, 'unlink', thread)
    await attach(a, 'move', thread, 200, otherThread)
    assert.deepEqual((await readShared()).threads.map((x) => x.thread).sort(), [thread, hidden].sort())
    assert.deepEqual(await readShared(a), original)
    await send('library/change-node', { id: alt, archived: true })
    await write('document_commit', edit, 403, a)
    await send('library/change-node', { id: alt, archived: false })
    console.log(
      'PASS A+B projected read, hidden and archived placements, global edit/upload/draft/archive denials, pending approval rechecks, isolated placement moves'
    )
    const both = await grant(rights, [area, alt])
    const direct = await grant(rights, [], [shared])
    const reviewer = await grant(['suggestions'], [], [shared])
    for (const key of [reviewer, narrow, ro, await grant(['documents'], [], [shared])])
      await write('document_commit', edit, 403, key)
    await write(
      'document_update',
      { document: shared, tags: ['both'], stamp: (await readShared(both)).stamp },
      200,
      both
    )
    await write(
      'document_update',
      { document: shared, title: 'Explicit', stamp: (await readShared(direct)).stamp },
      200,
      direct
    )
    const media = await write('upload', { ...up, document: shared, base: edit.base }, 200, direct)
    const mediaNode = {
      type: 'media',
      attrs: { id: uid(), file: media.file, name: media.name, mime: media.mime },
    }
    const revised = {
      ...edit,
      requestId: uid(),
      body: { ...rich, content: [...rich.content, mediaNode] },
    }
    await write('document_commit', revised, 404, both)
    await write(
      'document_commit',
      { ...edit, body: { type: 'doc', content: [{ type: 'unknown' }] } },
      400,
      direct
    )
    const committed = await write('document_commit', revised, 200, direct)
    assert.equal(committed.version, edit.base + 1)
    assert.deepEqual(await write('document_commit', revised, 200, direct), committed)
    await write('document_commit', { ...revised, label: 'Different' }, 409, direct)
    await write('document_commit', edit, 409, direct)
    await owner('revoke', { id: direct.id })
    await write('document_commit', revised, 401, direct)
    const live = await readShared()
    assert.equal(live.head, committed.version)
    assert.equal(live.attachments[0].file, media.file)
    assert.equal(live.body.content[0].content[0].marks[0].type, 'bold')
    assert.deepEqual(
      (await call('document', { document: shared, version: edit.base })).body,
      original.body
    )
    const requestMcp = {
      ...edit,
      requestId: uid(),
      base: live.head,
      body: live.body,
      label: 'MCP version',
    }
    requestMcp.body.content[0].content[0].text = 'Committed via MCP'
    const secondEdit = await tool('document_commit', requestMcp)
    assert.equal(secondEdit.version, live.head + 1)
    assert.deepEqual(await tool('document_commit', requestMcp), secondEdit)
    await tool('document_commit', { ...requestMcp, requestId: uid() }, true)
    assert.equal((await readShared()).body.content[0].content[0].text, 'Committed via MCP')
    const log = (await send('assistant')).events.filter((e) => e.action === 'document_commit')
    assert(
      log.some((e) => e.allowed && e.client === g.id) && log.some((e) => !e.allowed && e.client === a.id)
    )
    console.log(
      'PASS explicit document, all placements and workspace, immutable direct rich revisions via API and MCP, media ownership, invalid content, replay, stale, revoked, read-only, reviewer and audit'
    )
  }
  const idea = await tool('idea', {
    title: 'Field study',
    note: 'Evidence',
    pins: [{ document, version: latest.head, anchor: first.body.content[0].attrs.id }],
  })
  await tool('idea_edit', { id: idea.id, edition: 1, title: 'Updated study', note: 'Amended' })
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
    ].map((k) => [k, 'Fixture ' + k])
  )
  const p = await tool('plan', { ideas: [idea.id], fields })
  const v2 = await tool('plan', {
    plan: p.plan,
    base: p.id,
    ideas: [idea.id],
    fields: { ...fields, Title: 'Second edition' },
  })
  const project = (
    await tool('project', {
      name: 'Field lab',
      domain: 'Software',
      summary: 'Project',
      docs: [],
      links: [],
    })
  ).id
  await tool('project_edit', {
    id: project,
    edition: 1,
    name: 'Field lab revised',
    summary: 'Updated',
    links: [],
  })
  const records = async (entity) => (await call('portfolio', { entity, project })).items
  assert.equal((await records('projects'))[0].name, 'Field lab revised')
  const folders = (await records('folders'))[0]
  assert.equal((await folder(folders.topic)).name, 'Field lab revised')
  await place('link', folders.threads[0].id, undefined, project)
  assert((await records('projects'))[0].docs.includes(document))
  const milestone = uid(),
    sprint = uid(),
    item = uid()
  const entry = {
    id: item,
    name: 'First task',
    spec: 'Work',
    criteria: ['Prove'],
    tasks: [],
    labels: [],
    due: '',
    sprint,
    dependencies: [],
  }
  const scope = {
    plans: [v2.id],
    milestones: [{ id: milestone, name: 'Phase', date: '' }],
    sprints: [
      {
        id: sprint,
        milestone,
        name: 'Iteration',
        goal: 'Verify',
        spec: 'Test',
        requirements: ['Evidence'],
        start: '',
        end: '',
      },
    ],
    items: [entry, { ...entry, id: uid(), name: 'Second task', dependencies: [item] }],
  }
  const request = { project, base: null, reason: 'Initial scope', scope }
  const proposal = await tool('roadmap', request)
  await call('approve', { proposal: proposal.id }, 400)
  const road = await send('planning/approve', {
    proposal: proposal.id,
    reason: 'Synthetic owner decision',
  })
  const progress = {
    project,
    road: road.id,
    item,
    action: 'Status',
    status: 'Ready',
    seq: 0,
    note: 'Fixture',
  }
  await tool('progress', progress)
  await tool('progress', { ...progress, status: 'In Progress', seq: 1 })
  await tool('progress', {
    project,
    road: road.id,
    item,
    action: 'Evidence',
    note: 'Synthetic check',
    seq: 2,
  })
  await tool('progress', { ...progress, status: 'Done', seq: 3 }, true)
  await tool('progress', progress, true)
  const updated = {
    ...request,
    base: road.id,
    reason: 'Refine',
    scope: { ...scope, items: [{ ...entry, spec: 'Revised spec' }, scope.items[1]] },
  }
  const revision = await tool('roadmap', updated)
  await tool(
    'roadmap',
    {
      ...updated,
      scope: { ...scope, items: [{ ...entry, dependencies: [scope.items[1].id] }, scope.items[1]] },
    },
    true
  )
  const approved = await send('planning/approve', {
    proposal: revision.id,
    reason: 'Verify revision in fixture',
  })
  assert.equal(approved.version, 2)
  assert.equal((await records('roadmaps')).length, 2)
  assert.equal((await records('events')).filter((x) => x.actor.includes(g.id)).length, 3)
  const blocked = await tool('roadmap', { ...request, base: approved.id })
  console.log(
    'PASS MCP direct idea/edit, plan editions, project/rename/brief, milestone, sprint, items, dependencies, spec revision, activity and denied acceptance'
  )
  if (process.platform === 'win32') {
    const check = spawnSync(
      'powershell.exe',
      ['-NoProfile', '-File', 'scripts/Argus-Daxter.ps1', '-Fixture'],
      { env: { ...process.env, ARGUS_TEST_SECRET: g.token }, windowsHide: true, encoding: 'utf8' }
    )
    if (check.status !== 0) {
      console.error(check.stderr.replace(/argus4_[a-f0-9]+/gi, '[redacted]').slice(0, 450))
      throw Error('Windows preflight failed')
    }
    assert(check.stdout.includes('"authenticated":true') && !check.stdout.includes('argus4_'))
    const cli = spawnSync(
      'powershell.exe',
      ['-NoProfile', '-File', 'scripts/Argus-Daxter.ps1', '-Fixture', '-Call'],
      {
        env: { ...process.env, ARGUS_TEST_SECRET: g.token },
        input: JSON.stringify({ operation: 'folders', args: { kind: 'collection' } }) + '\n',
        windowsHide: true,
        timeout: 20000,
        encoding: 'utf8',
      }
    )
    assert(
      cli.status === 0 &&
        !cli.stdout.includes('argus4_') &&
        JSON.parse(cli.stdout).data.items.length > 0,
      'One-shot Windows call failed'
    )
    console.log('PASS synthetic Windows one-shot authenticated call')
    console.log('PASS synthetic Windows vault write, read-only MCP bridge preflight and cleanup')
  }
  const next = await owner('rotate', { id: g.id })
  await send(link, undefined, 401, g)
  await tool('idea', { title: 'No', note: 'Blocked', pins: [] }, true)
  await send(link, undefined, 200, next)
  await owner('revoke', { id: g.id })
  await send(link, undefined, 401, next)
  await write('document_create', create, 401, next)
  await send('planning/approve', { proposal: blocked.id, reason: 'Blocked' }, 403)
  const audit = await send('assistant')
  assert(!JSON.stringify(audit).includes('argus4_'))
  assert(audit.events.some((e) => e.action === 'progress' && !e.allowed && e.client === g.id))
  console.log(
    'PASS rotation, revocation including saved attachment URL, blocked roadmap approval, audit redaction'
  )
} finally {
  child.stdin.end()
  child.kill()
}
