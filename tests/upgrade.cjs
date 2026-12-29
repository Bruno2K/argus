// Supply an independent, built 651c886 checkout at M1_ROOT. Requires fresh disposable stores.
const { resolve } = require('node:path')
const assert = require('node:assert/strict')
const old = resolve(process.env.M1_ROOT)
const { prepare: oldPrepare, connect } = require(old + '/apps/api/dist/migrate')
const { buildApp: oldBuild } = require(old + '/apps/api/dist/app')
const { prepareBucket, storageClient, bucket } = require(old + '/apps/api/dist/storage')
const { prepare } = require('../apps/api/dist/migrate')
const { buildApp } = require('../apps/api/dist/app')
const { encodePassword } = require('../apps/api/dist/password')
const origin = 'http://127.0.0.1:18128'
const headers = { origin, 'content-type': 'application/json' }
async function test() {
  assert(process.env.M2_PRIVATE_TEST === '1' && process.env.SAMPLE_PASSWORD)
  const pool = connect(),
    s3 = storageClient()
  let app
  const start = async (build) => {
    app = await build({
      pool,
      origin,
      checkStorage: () => s3.statObject(bucket, 'system/workspace-marker'),
    })
    await app.listen(0, '127.0.0.1')
  }
  const fetchApi = async (endpoint, body) =>
    fetch((await app.getUrl()) + '/api/' + endpoint, {
      headers,
      method: body ? 'POST' : 'GET',
      body: body ? JSON.stringify(body) : undefined,
    })
  const creds = { login: 'bruno', password: process.env.SAMPLE_PASSWORD }
  const owner = async () =>
    (
      await pool.query(
        'select owners.id,workspace.id as workspace,owners.password_digest from owners join workspaces workspace on owner_id=owners.id'
      )
    ).rows
  try {
    assert(!(await pool.query("select to_regclass('owners') as existing")).rows[0].existing)
    assert(!(await s3.bucketExists(bucket)))
    await oldPrepare(pool, process.env.OWNER_DIGEST)
    const marker = await prepareBucket(s3)
    await start(oldBuild)
    const response = await fetchApi('login', creds)
    assert.equal(response.status, 201)
    headers.cookie = response.headers.get('set-cookie').split(';')[0]
    const original = await owner()
    assert.equal(original.length, 1)
    assert.equal((await pool.query('select * from drizzle.__drizzle_migrations')).rowCount, 2)
    console.log(
      '651c886 initialized, one synthetic owner, active session, two M1 migrations and a private marker.'
    )
    await app.close()
    const replacement = await encodePassword('Synthetic alternate bootstrap passphrase')
    await prepare(pool, replacement)
    await start(buildApp)
    assert.deepEqual(await owner(), original)
    assert.equal((await (await fetchApi('session')).json()).workspaceId, original[0].workspace)
    assert.equal((await fetchApi('login', creds)).status, 201)
    const note = await (
      await fetchApi('library/create', {
        kind: 'Note',
        title: 'Reading order',
        plain: 'Post-upgrade note',
        tags: [],
      })
    ).json()
    assert(note.id)
    await app.close()
    await prepare(pool, replacement)
    await start(buildApp)
    assert.equal((await fetchApi('library/doc/' + note.id)).status, 200)
    assert.equal((await (await fetchApi('library')).json()).nodes.length, 3)
    assert.equal((await pool.query('select * from drizzle.__drizzle_migrations')).rowCount, 9)
    assert.equal((await prepareBucket(s3)).etag, marker.etag)
    assert.deepEqual(await owner(), original)
    console.log(
      'PASS M1 to M4 upgrade and API restart, nine migrations once, owner, workspace, password, prior session, stored note, protected defaults and object marker verified.'
    )
  } finally {
    await app?.close()
    await pool.end()
  }
}
test().catch((err) => {
  console.error(
    'Upgrade check failed',
    err.name,
    err.code,
    err.stack
      .split('\n')
      .filter((x) => x.includes(' at '))
      .slice(0, 5)
  )
  process.exitCode = 1
})
