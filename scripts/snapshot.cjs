// Offline operator tool. No HTTP route. API writes new immutable objects before committing metadata.
const { readFile, writeFile, mkdir } = require('node:fs/promises')
const { join } = require('node:path')
const { createHash } = require('node:crypto')
const assert = require('node:assert/strict')
const { drizzle } = require('drizzle-orm/node-postgres')
const { migrate } = require('drizzle-orm/node-postgres/migrator')
const { connect, migrationsFolder } = require('../apps/api/dist/migrate')
const { storageClient, bucket } = require('../apps/api/dist/storage')
const { getSchema } = require('@tiptap/core')
const { extensions } = require('../apps/api/dist/blocks')
const schema = getSchema(extensions())
const tables = [
  'owners',
  'workspaces',
  'nodes',
  'documents',
  'memberships',
  'revisions',
  'drafts',
  'files',
  'relations',
  'ideas',
  'plan_editions',
  'projects',
  'project_topics',
  'proposals',
  'decisions',
  'roadmaps',
  'work_events',
  'assistant_clients',
  'assistant_reviews',
  'assistant_events',
  'client_receipts',
  'client_archives',
  'portfolio_edits',
  'news_settings',
  'news_sources',
  'news_policies',
  'news_runs',
  'news_items',
  'news_observations',
  'news_editions',
  'news_marks',
  'news_positions',
  'news_watch',
  'news_ideas',
  'news_analysis',
  'research_log',
  'import_log',
]
const marker = 'system/workspace-marker'
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex')
const stamp = () => digest(readJournal())
function readJournal() {
  const { readFileSync } = require('node:fs')
  return JSON.parse(readFileSync(join(migrationsFolder, 'meta/_journal.json'), 'utf8'))
    .entries.map((e) => digest(readFileSync(join(migrationsFolder, e.tag + '.sql'))))
    .join(':')
}
const write = (name, bytes) => writeFile(name, bytes, { flag: 'wx', mode: 0o600 })
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/
function objects(data) {
  return [
    { key: marker, name: 'marker' },
    ...data.files.map((f) => {
      assert(uuid.test(f.id) && uuid.test(f.workspace), 'Invalid file identity')
      return { key: f.workspace + '/' + f.id, name: f.id, sha: f.sha, size: f.size, mime: f.mime }
    }),
  ]
}
function validate(data) {
  assert.deepEqual(Object.keys(data), tables)
  assert(data.owners.some((o) => o.login === 'bruno') && data.workspaces.length > 0, 'Owner missing')
  const revisions = new Map(data.revisions.map((r) => [r.document + '/' + r.version, r]))
  const files = new Map(data.files.map((f) => [f.id, f]))
  for (const doc of data.documents) assert(revisions.has(doc.id + '/' + doc.head), 'Missing head')
  for (const item of [...data.revisions, ...data.drafts]) {
    assert.equal(item.schema_version, 1)
    const doc = schema.nodeFromJSON(item.body)
    doc.check()
    doc.descendants((node) => {
      if (node.type.name === 'media') {
        const f = files.get(node.attrs.file)
        assert(
          f &&
            f.document === item.document &&
            f.workspace === item.workspace &&
            f.mime === node.attrs.mime,
          'Missing private attachment'
        )
      }
    })
  }
  for (const l of data.relations)
    if (l.kind === 'Cites')
      assert(
        revisions.get(l.target + '/' + l.version)?.body.content.some((n) => n.attrs?.id === l.anchor),
        'Invalid citation'
      )
  for (const event of data.research_log) {
    const r = event.data
    assert(
      data.nodes.some((n) => n.id === r.thread && n.workspace === event.workspace),
      'Research thread missing'
    )
    for (const ref of r.refs) {
      const rev = revisions.get(ref.document + '/' + ref.version)
      assert(
        rev?.workspace === event.workspace && rev.body.content.some((n) => n.attrs?.id === ref.anchor),
        'Research citation missing'
      )
      if (ref.observation)
        assert(
          data.news_observations.some(
            (o) => o.id === ref.observation && o.workspace === event.workspace && o.data.url === ref.url
          ),
          'Release mismatch'
        )
    }
    if (r.approved)
      assert(
        data.research_log.some(
          (x) =>
            x.report === event.report &&
            x.seq === r.approved &&
            x.action === 'approve' &&
            x.pdf?.startsWith('JVBERi0')
        ),
        'Approved PDF missing'
      )
    if (r.idea)
      assert(
        data.ideas.some(
          (i) =>
            i.workspace === event.workspace &&
            i.id === r.idea &&
            i.pins.some((p) => p.document === r.refs[0].document)
        ),
        'Research idea mismatch'
      )
  }
  return Object.fromEntries(tables.map((t) => [t, data[t].length]))
}
async function readDb(db) {
  await db.query("set local time zone 'UTC'")
  const hashes = (
    await db.query('select hash from drizzle.__drizzle_migrations order by created_at')
  ).rows.map((r) => r.hash)
  assert.equal(hashes.join(':'), readJournal(), 'Unexpected database migration set')
  const data = {}
  for (const t of tables) {
    const order = t === 'memberships' ? 'thread,document' : 'id'
    data[t] = (
      await db.query(`select * from (select to_jsonb(t) as item from ${t} t order by ${order}) rows`)
    ).rows.map((r) => r.item)
  }
  return data
}
async function readObject(client, key) {
  const bytes = []
  for await (const chunk of await client.getObject(bucket, key)) bytes.push(chunk)
  return Buffer.concat(bytes)
}
async function create(dir, db, client) {
  await mkdir(dir, { mode: 0o700 })
  await db.query('begin isolation level repeatable read read only')
  const data = await readDb(db)
  await db.query('commit')
  const counts = validate(data)
  const json = JSON.stringify(data)
  await write(join(dir, 'records.json'), json)
  const manifest = {
    format: 'argus-m6.1',
    migration: stamp(),
    created: new Date().toISOString(),
    counts,
    database: digest(json),
    objects: {},
  }
  for (const obj of objects(data)) {
    const bytes = await readObject(client, obj.key)
    const sha = digest(bytes)
    if (obj.sha) assert(sha === obj.sha && obj.size === bytes.length, 'Object mismatch')
    manifest.objects[obj.name] = sha
    await write(join(dir, obj.name), bytes)
  }
  // A manifest written last distinguishes complete copies. Retain its fingerprint separately.
  const text = JSON.stringify(manifest, null, 2)
  await write(join(dir, 'manifest.json'), text)
  return { manifest: digest(text), counts }
}
async function inspect(dir, fingerprint) {
  const bytes = await readFile(join(dir, 'manifest.json'))
  assert(digest(bytes) === fingerprint, 'Missing or incorrect trusted manifest fingerprint')
  const m = JSON.parse(bytes.toString())
  assert(m.format === 'argus-m6.1' && m.migration === stamp(), 'Incompatible snapshot')
  const json = await readFile(join(dir, 'records.json'))
  assert.equal(digest(json), m.database, 'Database checksum mismatch')
  const data = JSON.parse(json.toString())
  assert.deepEqual(validate(data), m.counts)
  assert.equal(Object.keys(m.objects).length, objects(data).length)
  const file = async (o) => {
    const contents = await readFile(join(dir, o.name))
    const sha = digest(contents)
    assert(
      sha === m.objects[o.name] && (!o.sha || (sha === o.sha && contents.length === o.size)),
      'Object checksum mismatch'
    )
    return contents
  }
  for (const o of objects(data)) await file(o)
  return { data, file, m }
}
async function restore(dir, fingerprint, db, client) {
  assert(
    process.env.ARGUS_EMPTY_RESTORE === 'YES',
    'Set ARGUS_EMPTY_RESTORE=YES only in a fresh isolated project'
  )
  const { data, file, m } = await inspect(dir, fingerprint)
  await db.query('select pg_advisory_lock(18128001)')
  const existing = await db.query(
    "select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and c.relkind in ('r','p','v','m','S') limit 1"
  )
  assert(existing.rowCount === 0, 'Refusing nonempty database')
  assert(!(await client.bucketExists(bucket)), 'Refusing existing library bucket')
  await migrate(drizzle(db), { migrationsFolder })
  await db.query('begin')
  await db.query(
    'alter table workspaces disable trigger workspace_defaults; alter table projects disable trigger project_defaults; alter table documents disable trigger init_document; alter table revisions disable trigger on_publication'
  )
  for (const table of tables)
    await db.query(
      `insert into ${table} select * from jsonb_populate_recordset(null::${table},$1::jsonb)`,
      [JSON.stringify(data[table])]
    )
  await db.query('set constraints all immediate')
  await db.query(
    'alter table workspaces enable trigger workspace_defaults; alter table projects enable trigger project_defaults; alter table revisions enable trigger on_publication'
  )
  await db.query('alter table documents enable trigger init_document')
  await db.query(
    'select index_head(r.workspace,r.document,r.body) from revisions r join documents d on d.id=r.document and d.head=r.version'
  )
  const copy = await readDb(db)
  assert(digest(JSON.stringify(copy)) === m.database, 'Restored records differ')
  assert.equal((await db.query('select 1 from sessions')).rowCount, 0)
  // Recovery never re-enables old credentials, including for pending proposals.
  await db.query('update assistant_clients set revoked=now() where revoked is null')
  assert.equal((await db.query('select 1 from assistant_keys')).rowCount, 0)
  assert.equal((await db.query('select 1 from assistant_clients where revoked is null')).rowCount, 0)
  await client.makeBucket(bucket, 'us-east-1')
  for (const o of objects(copy)) {
    const contents = await file(o)
    await client.putObject(bucket, o.key, contents, contents.length, {
      'Content-Type': o.mime || 'application/octet-stream',
    })
    assert(digest(await readObject(client, o.key)) === m.objects[o.name], 'Restored bytes differ')
  }
  await db.query('commit')
  return {
    verified: m.counts,
    sessions: 0,
    activeClients: 0,
    keys: 0,
    objects: objects(copy).length,
    sharedDocuments: new Set(
      copy.memberships.map((m) => m.document).filter((d, i, a) => a.indexOf(d) !== i)
    ).size,
    approvedReports: copy.research_log.filter((e) => e.action === 'approve').length,
    linkedIdeas: copy.research_log.filter((e) => e.action === 'idea' && e.data.observation).length,
  }
}
async function run(op, dir, fingerprint) {
  assert(
    dir && ['create', 'verify', 'restore'].includes(op),
    'Use create DIR or verify/restore DIR TRUSTED_MANIFEST_SHA256'
  )
  if (op === 'verify') return (await inspect(dir, fingerprint)).m.counts
  const pool = connect()
  const db = await pool.connect()
  try {
    return op === 'create'
      ? await create(dir, db, storageClient())
      : await restore(dir, fingerprint, db, storageClient())
  } finally {
    db.release(true)
    await pool.end()
  }
}
module.exports = { run }
if (require.main === module)
  run(...process.argv.slice(2))
    .then((result) => console.log(JSON.stringify(result)))
    .catch((e) => {
      console.error(
        'Snapshot operation failed.',
        e.code || e.name,
        e.name === 'AssertionError'
          ? e.message.split('\n')[0]
          : 'Check local files, storage and database.'
      )
      process.exitCode = 1
    })
