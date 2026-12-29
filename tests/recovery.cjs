// Use only with a synthetic running local stack and a second, entirely disposable DB and S3.
const assert = require('node:assert/strict')
const { mkdtemp, rm, readFile, writeFile, rename } = require('node:fs/promises')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const { randomUUID } = require('node:crypto')
const { run } = require('../scripts/snapshot.cjs')
const { connect } = require('../apps/api/dist/migrate')
const { buildApp } = require('../apps/api/dist/app')
const { storageClient, bucket } = require('../apps/api/dist/storage')
async function test(dir) {
  const origin = 'http://127.0.0.1:18128'
  let base = origin,
    cookie = ''
  assert(process.env.M2_PRIVATE_TEST === '1' && process.env.SAMPLE_PASSWORD)
  const target = process.env.RECOVERY_DATABASE_URL,
    port = process.env.RECOVERY_S3_PORT
  assert(target && new URL(target).pathname === '/recovery_test' && target !== process.env.DATABASE_URL)
  assert(port && port !== (process.env.S3_PORT || '9000'))
  const call = async (path, body, expected = body ? 201 : 200) => {
    const res = await fetch(base + '/api/' + path, {
      method: body ? 'POST' : 'GET',
      headers: { cookie, origin, 'content-type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    })
    assert.equal(res.status, expected, path + ' returned ' + res.status)
    if (res.headers.get('set-cookie')) cookie = res.headers.get('set-cookie').split(';')[0]
    return res
  }
  const req = async (path, body) => (await call('library/' + path, body)).json()
  const login = () => call('login', { login: 'bruno', password: process.env.SAMPLE_PASSWORD })
  await login()
  const old = cookie
  const tag = randomUUID()
  const create = async (kind) =>
    (
      await req('create', {
        kind,
        title: 'Prototype ' + kind,
        plain: 'Synthetic reading notes',
        tags: [tag],
      })
    ).id
  const id = await create('Page'),
    targetId = await create('Note')
  const area = (await req('add-node', { kind: 'area', name: 'Archive ' + tag })).id
  const topic = (await req('add-node', { kind: 'topic', name: 'X-Men', parent: area })).id
  const thread = (await req('add-node', { kind: 'thread', name: 'Reading Guide', parent: topic })).id
  for (const doc of [id, targetId]) await req('file', { id: doc, thread })
  await req('primary', { id, thread })
  const anchor = (await req('doc/' + targetId)).rev.body.content[0].attrs.id
  await req('relate', { id, target: targetId, kind: 'Cites', version: 1, anchor })
  const wav = Buffer.alloc(204)
  wav.write('RIFF')
  wav.writeUInt32LE(196, 4)
  wav.write('WAVEfmt ', 8)
  wav.writeUInt32LE(16, 16)
  wav.writeUInt16LE(1, 20)
  wav.writeUInt16LE(1, 22)
  wav.writeUInt32LE(8000, 24)
  wav.writeUInt32LE(16000, 28)
  wav.writeUInt16LE(2, 32)
  wav.writeUInt16LE(16, 34)
  wav.write('data', 36)
  wav.writeUInt32LE(160, 40)
  const attrs = await req('upload', {
    id,
    name: 'silence.wav',
    mime: 'audio/wav',
    data: wav.toString('base64'),
  })
  const body = (await req('doc/' + id)).rev.body
  body.content.push({ type: 'media', attrs: { ...attrs, id: randomUUID() } })
  const draft = { id, draft: randomUUID(), base: 1, seq: 1, body, schema: 1 }
  await req('save', draft)
  await req('publish', draft)
  await req('save', { ...draft, base: 2, draft: randomUUID() })
  const planning = async () => (await call('planning')).json()
  const baseline = await planning()
  const exportsOf = async () =>
    Promise.all(baseline.roadmaps.map(async (r) => (await call('planning/export/' + r.id)).json()))
  const approved = await exportsOf()
  const before = await req('doc/' + id)
  const copy = join(dir, 'snapshot')
  const { manifest, counts } = await run('create', copy)
  console.log('Snapshot', counts)
  process.env.ARGUS_EMPTY_RESTORE = 'YES'
  await assert.rejects(run('restore', copy, manifest), /nonempty database/)
  const original = process.env.DATABASE_URL
  process.env.DATABASE_URL = target
  await assert.rejects(run('restore', copy, manifest), /existing library bucket/)
  process.env.S3_PORT = port
  const obj = join(copy, attrs.file)
  const restoredBytes = await readFile(obj)
  await rename(obj, obj + '.missing')
  await assert.rejects(run('restore', copy, manifest), /ENOENT/)
  await writeFile(obj, 'corrupted')
  await assert.rejects(run('restore', copy, manifest), /Object checksum/)
  await writeFile(obj, restoredBytes)
  const records = join(copy, 'records.json')
  const saved = await readFile(records)
  await writeFile(records, '{}')
  await assert.rejects(run('restore', copy, manifest), /Database checksum/)
  await writeFile(records, saved)
  await assert.rejects(run('restore', copy, 'bad'), /fingerprint/)
  assert.deepEqual(await run('verify', copy, manifest), counts)
  console.log(
    'Rejected live database, existing bucket, missing file, corrupt bytes, corrupt records and wrong fingerprint.'
  )
  console.log('Restore', await run('restore', copy, manifest))
  const pool = connect()
  const s3 = storageClient()
  const app = await buildApp({
    pool,
    origin,
    checkStorage: () => s3.statObject(bucket, 'system/workspace-marker'),
  })
  try {
    await app.listen(0, '127.0.0.1')
    base = await app.getUrl()
    await call('session', undefined, 401)
    await login()
    assert.deepEqual(await planning(), baseline)
    assert.deepEqual(await exportsOf(), approved)
    console.log(
      'PASS planning state, versioned exports and references match after recovery.',
      approved.length,
      'roadmaps'
    )
    assert.deepEqual(await req('doc/' + id), before)
    assert.deepEqual(Buffer.from(await (await call('library/files/' + attrs.file)).arrayBuffer()), wav)
    const hits = await req('search?q=synthetic&tag=' + tag)
    assert.equal(hits.length, 2)
    assert((await req('doc/' + targetId)).links[0].incoming)
    await req('restore', { id, base: 2, version: 1 })
    assert.equal((await req('doc/' + id)).head, 3)
    assert(
      (
        await fetch(
          'http://' + process.env.S3_HOST + ':' + port + '/' + bucket + '/system/workspace-marker'
        )
      ).status === 403
    )
  } finally {
    await app.close()
    await pool.end()
  }
  process.env.DATABASE_URL = original
  base = origin
  cookie = old
  assert.deepEqual(await req('doc/' + id), before)
  assert.deepEqual(Buffer.from(await (await call('library/files/' + attrs.file)).arrayBuffer()), wav)
  console.log(
    'PASS old session denied, new login works, citations, search and bytes identical, independent write left original untouched.'
  )
}
mkdtemp(join(tmpdir(), 'argus-synthetic-'))
  .then(async (dir) => {
    try {
      await test(dir)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
  .catch((e) => {
    console.error(
      e.message.slice(0, 300),
      e.stack
        .split('\n')
        .filter((x) => x.includes(' at '))
        .slice(0, 5)
    )
    process.exitCode = 1
  })
