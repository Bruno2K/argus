// Local, read-only, no database credentials or network required. Never print record values.
const { readFile } = require('node:fs/promises')
const { join } = require('node:path')
const { createHash } = require('node:crypto')
const { isDeepStrictEqual } = require('node:util')
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex')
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
]
const check = (ok, where) => {
  if (!ok) throw new Error(where)
}
async function loadSnapshot(dir, trusted, format) {
  const read = (name) => readFile(join(dir, name))
  const json = await read('manifest.json')
  check(sha(json) === trusted, 'manifest fingerprint')
  const manifest = JSON.parse(json)
  check(format.includes(manifest.format), 'snapshot format')
  const bytes = await read('records.json')
  check(sha(bytes) === manifest.database, 'records checksum')
  const data = JSON.parse(bytes)
  for (const table of tables)
    check(Array.isArray(data[table]) && data[table].length === manifest.counts[table], table + ' count')
  const expected = new Set(['marker', ...data.files.map((f) => f.id)])
  check(expected.size === Object.keys(manifest.objects).length, 'object count')
  for (const id of expected) {
    check(id === 'marker' || /^[0-9a-f-]{36}$/.test(id), 'object identifier')
    check(sha(await read(id)) === manifest.objects[id], 'object bytes')
  }
  return { data, objects: manifest.objects, format: manifest.format }
}
async function compare(oldDir, oldHash, newDir, newHash) {
  const before = await loadSnapshot(oldDir, oldHash, [
    'argus-m2.1',
    'argus-m3.1',
    'argus-m3.2',
    'argus-m4.1',
    'argus-m4.2',
    'argus-m5',
    'argus-m5.1',
    'argus-m5.2',
    'argus-m6.1',
  ])
  const after = await loadSnapshot(newDir, newHash, [
    'argus-m3.1',
    'argus-m3.2',
    'argus-m4.1',
    'argus-m4.2',
    'argus-m5',
    'argus-m5.1',
    'argus-m5.2',
    'argus-m6.1',
  ])
  const prior = { ...after.data }
  if (!before.data.project_topics && prior.project_topics) {
    // Account for precisely the managed folders and initial links of 0006.
    // Never ignore additions to a pre-existing thread or missing records.
    const added = new Set()
    const expected = new Set()
    const actual = new Set()
    const mappings = prior.project_topics
    check(mappings.length === prior.projects.length, 'project count')
    for (const w of prior.workspaces) {
      const roots = prior.nodes.filter((n) => n.workspace === w.id && n.system_key === 'Projects')
      check(roots.length === 1, 'system root')
      added.add(roots[0].id)
      for (const p of prior.projects.filter((p) => p.workspace === w.id)) {
        const topic = mappings.find((m) => m.workspace === w.id && m.id === p.id)?.topic
        check(
          prior.nodes.some((n) => n.id === topic && n.parent === roots[0].id),
          'project topic'
        )
        added.add(topic)
        const threads = prior.nodes.filter((n) => n.parent === topic)
        check(threads.length === 4, 'project threads')
        for (const doc of p.docs) expected.add(p.id + '/' + doc)
        for (const t of threads) {
          added.add(t.id)
          for (const m of prior.memberships.filter((m) => m.thread === t.id)) {
            const key = p.id + '/' + m.document
            check(!actual.has(key) && !m.featured, 'duplicate or promoted link')
            actual.add(key)
          }
        }
      }
    }
    check(isDeepStrictEqual(actual, expected), 'project links')
    prior.nodes = prior.nodes.filter((n) => !added.has(n.id))
    prior.memberships = prior.memberships.filter((m) => !added.has(m.thread))
  }
  for (const name of Object.keys(before.data))
    check(isDeepStrictEqual(before.data[name], prior[name]), 'changed ' + name)
  check(isDeepStrictEqual(before.objects, after.objects), 'object inventory')
  const { documents, files, revisions, memberships } = after.data
  return {
    active: documents.filter((d) => !d.archived).length,
    archived: documents.filter((d) => d.archived).length,
    attachments: files.length,
    revisions: revisions.length,
    memberships: memberships.length,
  }
}
module.exports = { compare }
if (require.main === module) {
  compare(...process.argv.slice(2))
    .then((r) => console.log('PASS prior records, project filing, marker and private objects match.', r))
    .catch(() => {
      console.error(
        'STOP. Snapshot validation or comparison failed. Check version, paths, fingerprints and the local copies before allowing writes.'
      )
      process.exitCode = 1
    })
}
