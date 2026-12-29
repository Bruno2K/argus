// Disposable stores only. M2_ROOT must point to a separate built checkout at 3203cbf.
const { join, resolve } = require('node:path')
const { mkdtemp, rm, cp, appendFile } = require('node:fs/promises')
const { tmpdir } = require('node:os')
const assert = require('node:assert/strict')
const { createHash, randomUUID } = require('node:crypto')
const { prepare, connect, migrationsFolder } = require('../apps/api/dist/migrate')
const root = resolve(process.env.M2_ROOT)
const old = require(root + '/apps/api/dist/migrate')
const backup = require(root + '/scripts/snapshot.cjs')
const { prepareBucket, storageClient, bucket } = require(root + '/apps/api/dist/storage')
const { encodePassword, digest } = require('../apps/api/dist/password')
const sha = (x) => createHash('sha256').update(x).digest('hex')
async function seed(db, s3) {
  const w = (await db.query('select id from workspaces')).rows[0].id
  const topic = randomUUID(),
    thread = randomUUID()
  await db.query(
    "insert into nodes(id,workspace,parent,kind,name) select $1,$2,id,'topic','Synthetic notes' from nodes where workspace=$2 and system_key='Research'",
    [topic, w]
  )
  await db.query(
    "insert into nodes(id,workspace,parent,kind,name) values($1,$2,$3,'thread','Reference pack')",
    [thread, w, topic]
  )
  await db.query(
    `insert into documents(workspace,title,kind,tags,plain,archived)
 select $1,'Fixture '||n,'Page',array['CALLOUT','Mixed Case','ação','group-'||(n%11)],repeat('Synthetic reference text. ',15),n>580 from generate_series(1,1321) n`,
    [w]
  )
  await db.query(
    'insert into memberships(workspace,thread,document) select workspace,$1,id from documents',
    [thread]
  )
  const docs = (await db.query('select id from documents order by archived,id')).rows
  for (const [i, { id }] of [...docs.slice(0, 33), ...docs.slice(-33)].entries()) {
    const file = randomUUID(),
      name = 'test-' + i + '.png'
    const bytes = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aH/EAAAAASUVORK5CYII=',
      'base64'
    )
    await s3.putObject(bucket, w + '/' + file, bytes)
    await db.query("insert into files values($1,$2,$3,$4,'image/png',$5,$6)", [
      file,
      w,
      id,
      name,
      bytes.length,
      sha(bytes),
    ])
    const body = {
      type: 'doc',
      content: [
        {
          type: 'heading',
          attrs: { id: randomUUID(), level: 2 },
          content: [{ type: 'text', text: 'Research notes ' + i }],
        },
        {
          type: 'blockquote',
          attrs: { id: randomUUID() },
          content: [
            {
              type: 'paragraph',
              attrs: { id: randomUUID() },
              content: [{ type: 'text', text: 'Synthetic callout', marks: [{ type: 'bold' }] }],
            },
          ],
        },
        { type: 'media', attrs: { id: randomUUID(), file, name, mime: 'image/png' } },
      ],
    }
    await db.query(
      "insert into revisions(workspace,document,version,body,author,label) values($1,$2,2,$3,'Synthetic','Structured')",
      [w, id, body]
    )
    await db.query('update documents set head=2 where id=$1', [id])
  }
  await db.query(
    "insert into relations(workspace,source,target,kind,version,anchor) select $1,$2,$3,'Cites',2,(body#>>'{content,0,attrs,id}')::uuid from revisions where document=$3 and version=2",
    [w, docs[0].id, docs[1].id]
  )
  await db.query(
    "insert into sessions(owner_id,token_digest,expires_at) select id,$1,now()+interval '1 hour' from owners",
    [digest(randomUUID())]
  )
}
async function signature(db, s3) {
  const result = {}
  for (const table of [
    'owners',
    'workspaces',
    'nodes',
    'documents',
    'memberships',
    'revisions',
    'drafts',
    'files',
    'relations',
    'sections',
  ]) {
    const ordered = (
      await db.query(
        'select to_jsonb(t)::text as j from ' +
          table +
          ' t ' +
          (table === 'nodes' ? "where system_key is distinct from 'Projects' " : '') +
          'order by 1'
      )
    ).rows
    result[table] = sha(JSON.stringify(ordered))
  }
  const objects = {}
  for (const file of [
    { key: 'system/workspace-marker' },
    ...(await db.query("select workspace||'/'||id as key,sha from files")).rows,
  ]) {
    const chunks = []
    for await (const chunk of await s3.getObject(bucket, file.key)) chunks.push(chunk)
    objects[file.key] = sha(Buffer.concat(chunks))
    if (file.sha) assert.equal(objects[file.key], file.sha)
  }
  return { result, objects }
}
async function test(folder) {
  const target = process.env.ROLLBACK_DATABASE_URL,
    port = process.env.ROLLBACK_S3_PORT
  assert(
    process.env.M2_PRIVATE_TEST === '1' &&
      new URL(target).pathname === '/rollback_test' &&
      port &&
      port !== (process.env.S3_PORT || '9000')
  )
  const db = connect(),
    s3 = storageClient()
  let copy
  try {
    assert(!(await db.query("select to_regclass('owners') as existing")).rows[0].existing)
    assert(!(await s3.bucketExists(bucket)))
    await old.prepare(db, process.env.OWNER_DIGEST)
    await prepareBucket(s3)
    await seed(db, s3)
    const before = await signature(db, s3)
    const counts = (
      await db.query(
        'select count(*) filter(where not archived) as active,count(*) filter(where archived) as archived from documents'
      )
    ).rows[0]
    assert.deepEqual(counts, { active: '580', archived: '741' })
    const dir = join(folder, 'backup')
    const { manifest, counts: totals } = await backup.run('create', dir)
    assert.equal(totals.files, 66)
    assert.equal(totals.memberships, 1321)
    console.log('Synthetic 3203cbf fixture', counts, totals)
    const broken = join(folder, 'migrations')
    await cp(migrationsFolder, broken, { recursive: true })
    await appendFile(join(broken, '0005_planning.sql'), '\nSELECT 1/0;\n')
    await assert.rejects(
      prepare(db, process.env.OWNER_DIGEST, broken),
      (e) => e.cause?.code === '22012' || e.code === '22012'
    )
    assert.equal((await db.query("select to_regclass('projects') as table")).rows[0].table, null)
    assert.equal((await db.query('select * from drizzle.__drizzle_migrations')).rowCount, 5)
    assert.deepEqual(await signature(db, s3), before)
    console.log(
      'PASS forced failure at the end of 0005 rolled back all DDL and kept original records and bytes.'
    )
    const different = await encodePassword('Unused alternate bootstrap')
    await prepare(db, different)
    await prepare(db, different)
    assert.equal((await db.query('select * from drizzle.__drizzle_migrations')).rowCount, 9)
    assert.equal((await db.query('select * from sessions')).rowCount, 1)
    assert.deepEqual(await signature(db, s3), before)
    console.log(
      'PASS repeated M3 startup, owner hash, all M2 content, search, tags, memberships, rich revisions and file checksums unchanged.'
    )
    const after = join(folder, 'm3-backup')
    const { manifest: postHash } = await require('../scripts/snapshot.cjs').run('create', after)
    const { compare } = require('../scripts/compare-snapshots.cjs')
    await assert.rejects(compare(dir, manifest, after, 'untrusted'), /fingerprint/)
    const same = await compare(dir, manifest, after, postHash)
    assert.deepEqual(same, {
      active: 580,
      archived: 741,
      attachments: 66,
      revisions: 1387,
      memberships: 1321,
    })
    console.log('PASS independent M2 and M3 snapshot comparison, wrong fingerprint refused.', same)
    process.env.DATABASE_URL = target
    process.env.S3_PORT = port
    process.env.ARGUS_EMPTY_RESTORE = 'YES'
    const restored = await backup.run('restore', dir, manifest)
    assert.deepEqual(restored.verified, totals)
    copy = connect()
    assert.equal((await copy.query('select * from sessions')).rowCount, 0)
    assert.deepEqual(await signature(copy, storageClient()), before)
    await copy.query("update documents set title='Changed only on restore' where title='Fixture 1'")
    assert.deepEqual(await signature(db, s3), before)
    console.log(
      'PASS isolated rollback with original M2 snapshot tool, five migrations, no restored sessions, independent writes.'
    )
  } finally {
    await copy?.end()
    await db.end()
  }
}
mkdtemp(join(tmpdir(), 'planning-upgrade-'))
  .then(async (folder) => {
    try {
      await test(folder)
    } finally {
      await rm(folder, { recursive: true, force: true })
    }
  })
  .catch((err) => {
    console.error(
      err.name,
      err.code,
      err.message.slice(0, 240),
      err.stack
        .split('\n')
        .filter((s) => s.includes(' at '))
        .slice(0, 4)
    )
    process.exitCode = 1
  })
