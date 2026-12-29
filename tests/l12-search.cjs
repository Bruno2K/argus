const assert = require('node:assert/strict')
const fs = require('node:fs')
const { join } = require('node:path')

module.exports = async ({ request, root, preview }) => {
  const name = 'Cuba fixture G20'
  const create = (title, tags = ['geopolitics']) =>
    request('library/create', {
      kind: 'Note',
      title,
      tags,
      plain: 'Fixture paragraph about a diplomatic meeting.',
    })
  const open = (params) => request('workspace-search?' + new URLSearchParams(params))
  const archive = await create('Cuba fixture archived')
  await request('library/archive', { id: archive.id, archived: true })
  const first = await create(name)
  await create('Alternate reference', ['fixture'])
  for (let i = 0; i < 26; i++) await create('Fixture selection ' + i, ['fixture'])
  const results = await open({ q: name })
  assert.equal(results.rows[0].title, name)
  assert(results.rows[0].href.includes('doc=' + first.id + '&rev=1'))
  assert.equal(
    (await open({ q: 'diplomatic meeting', tag: 'geopolitics', kind: 'Document' })).rows.length,
    1
  )
  assert((await open({ q: 'diplomatic meeting', tag: 'geopolitics' })).rows[0].href.includes('&anchor='))
  assert(!(await open({ q: 'Cuba' })).rows.some((x) => x.id === archive.id))
  assert.equal((await open({ q: 'Fixture', kind: 'Story' })).rows.length, 0)
  assert(
    (await open({ q: 'Newsletters', kind: 'Collection' })).rows.some((x) =>
      x.href.startsWith('#/documents?folder=')
    )
  )
  assert.equal((await open({ q: 'Cuba', to: '2000-01-01' })).rows.length, 0)
  assert.deepEqual((await open({ q: 'noresults-5182' })).rows, [])
  const p1 = await open({ q: 'Fixture' })
  const p2 = await open({ q: 'Fixture', page: 2 })
  assert.equal(p1.rows.length, 12)
  assert.equal(p1.more, true)
  assert(p2.rows.every((x) => !p1.rows.some((y) => x.id === y.id)))
  await request('workspace-search?q=Fixture&kind=unknown', undefined, 400)
  await request('workspace-search?q=Fixture&page=101', undefined, 400)
  await request('workspace-search?q=Fixture&from=2026-12-31&to=2026-12-01', undefined, 400)
  const grant = await request('assistant/issue', {
    whole: false,
    label: 'L12 isolated reader',
    permission: 'read',
    folders: [],
    documents: [first.id],
    capabilities: [],
  })
  await request('workspace-search?q=Fixture', undefined, 401, grant.token)
  console.log(
    'PASS owner-only discovery, archive exclusion, typed/date/tag filters, stable pages, exact revision and passage'
  )
  if (!preview) return
  console.log('L12 fixture ready')
  await new Promise((resolve) => {
    const timer = setInterval(() => {
      if (fs.existsSync(join(root, 'finished'))) {
        clearInterval(timer)
        resolve()
      }
    }, 1000)
    timer.unref()
    setTimeout(() => {
      clearInterval(timer)
      resolve()
    }, 600000).unref()
  })
}
