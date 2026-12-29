// Isolated PostgreSQL fixture only. No network clients or production secrets.
const assert = require('node:assert/strict')
const { randomUUID } = require('node:crypto')
const path = '../apps/api/dist/'
const { connect } = require(path + 'migrate')
const { scoped } = require(path + 'library')
const { saveSource, install } = require(path + 'news/registry')
const { claim, persist, capture } = require(path + 'news/intake')
const { browse, desk, operate } = require(path + 'news/desk')
const { buildDay, catchDays } = require(path + 'news/editions')
const { parseFeed, receive, reconcile, normalize } = require(path + 'news/adapters')
const { publicIP, address, endpoint, redirect, decode, FeedError, maxBytes, meters } = require(
  path + 'news/transport'
)
const { defaults, decide, dayAt, shift } = require(path + 'news/model')
const { starters } = require(path + 'news/catalog')
const { gzipSync } = require('node:zlib')
assert(
  process.env.ARGUS_TEST_DATABASE === 'newsletter-disposable' &&
    new URL(process.env.DATABASE_URL).hostname === '127.0.0.1'
)
const pool = connect()
async function run() {
  if (process.env.ARGUS_TEST_INIT === 'yes') {
    await require(path + 'migrate').prepare(pool, '0'.repeat(32) + ':' + '0'.repeat(128))
    const actor = (await pool.query('select id as "workspaceId",owner_id as "ownerId" from workspaces'))
      .rows[0]
    await scoped(pool, actor, true, (s) => install(s))
  }

  const actor = (await pool.query('select id as "workspaceId",owner_id as "ownerId" from workspaces'))
    .rows[0]
  actor.name = 'Synthetic'
  const tx = (fn) => scoped(pool, actor, true, fn)
  const op = (name, data) => operate(pool, actor, name, data)
  const read = (b) => tx((s) => browse(s, b))
  const add = (config) => tx((s) => saveSource(s, { config }))
  const pull = (src, batch, err) =>
    tx(async (s) => persist(s, await claim(s, src.id, 'Scheduled'), batch, err))
  const schedule = (src) =>
    tx((s) => s.rows('update news_sources set due=now() where workspace=$1 and id=$2', src.id))
  const base = {
    ...defaults,
    kind: 'Feed',
    access: true,
    terms: 'https://publisher.org/terms',
    name: 'Local publisher',
    mode: 'MATCH',
    include: 'café, category=Code, language:pt, tags:micro, section:local',
    exclude: 'sponsored',
    endpoint: 'https://publisher.org/feed',
    excerpt: true,
  }
  for (const u of [
    'http://localhost/',
    'https://127.1/',
    'https://2130706433/',
    'https://[::1]/',
    'https://169.254.169.254/',
    'https://site.org@localhost/',
    'https://example.org/?key=secret',
    'file:///test',
    'https://name.internal',
    'https://api.openai.com/v1',
  ])
    assert.throws(() => endpoint(u))
  for (const ip of [
    '127.0.0.1',
    '0.0.0.0',
    '172.17.0.1',
    '10.0.0.1',
    '192.168.1.1',
    '100.100.100.200',
    '::1',
    'fe80::7',
    '::ffff:127.0.0.1',
    'fc00::1',
    '169.254.169.254',
  ])
    assert(!publicIP(ip), ip)
  assert(publicIP('8.8.8.8'))
  assert.throws(() => redirect(address(base.endpoint), 'https://evil.org'))
  assert.throws(() => redirect(address(base.endpoint), '//127.0.0.1'))
  assert.throws(() => decode(gzipSync(Buffer.alloc(maxBytes + 1)), 'gzip'))
  assert.throws(() => decode(Buffer.alloc(maxBytes + 1)))
  for (const xml of [
    '<!DOCTYPE rss [<!ENTITY a SYSTEM "file:///x">]><rss/>',
    '<rss><channel>',
    '<html/>',
  ])
    assert.throws(() => parseFeed(base, xml))
  const rss = parseFeed(
    base,
    '<rss><channel><item><category>Code</category><title>Title</title><link>https://publisher.org/one</link><enclosure url="https://publisher.org/media.mp3"/><description><![CDATA[<b>ok</b>]]></description><pubDate>bad</pubDate></item></channel></rss>'
  )
  assert.equal(rss.rows[0].published, null)
  assert.equal(rss.rows[0].description, 'ok')
  assert(rss.rows[0].media)
  assert(decide(base, rss.rows[0]).matched)
  for (const [title, expected] of [
    ['CAFE story', true],
    ['cafeine', false],
    ['Café sponsored', false],
    ['', false],
  ])
    assert.equal(decide(base, { title }).matched, expected)
  assert(!decide({ ...base, include: '' }, { title: 'café' }).matched)
  assert(decide({ ...base, include: 'title~fun' }, { title: 'fund' }).matched)
  assert(!decide({ ...base, mode: 'ALL' }, { title: 'sponsored' }).matched)
  assert.equal(dayAt(new Date('2026-02-02T02:59:59Z'), 'America/Sao_Paulo'), '2026-02-01')
  assert.equal(dayAt(new Date('2026-02-02T03:00:00Z'), 'America/Sao_Paulo'), '2026-02-02')
  const yt = starters.find((a) => a.kind === 'YouTube'),
    ch = new URL(yt.endpoint).searchParams.get('channel_id')
  const atom = (t) =>
    '<feed><entry><yt:videoId>abcdefghijk</yt:videoId><yt:channelId>' +
    ch +
    '</yt:channelId><title>' +
    t +
    '</title></entry></feed>'
  const first = parseFeed(yt, atom('Off topic')).rows[0]
  assert(decide(yt, first).matched)
  assert.equal(first.provider, parseFeed(yt, atom('Edit')).rows[0].provider)
  let calls = 0
  const stub = async (url) => {
    calls++
    return {
      text: JSON.stringify(
        url.includes('/channels?')
          ? {
              items: [{ id: ch, contentDetails: { relatedPlaylists: { uploads: 'UU' + ch.slice(2) } } }],
            }
          : {
              nextPageToken: 'next',
              items: [
                {
                  snippet: { videoOwnerChannelId: ch, playlistId: 'UU' + ch.slice(2) },
                  contentDetails: { videoId: 'abcdefghijk' },
                },
              ],
            }
      ),
    }
  }
  await assert.rejects(reconcile(yt, {}, stub))
  assert.equal(calls, 0)
  const back = await reconcile({ ...yt, playlist: true, cap: 3 }, {}, stub, async () => 'z'.repeat(22))
  assert.equal(calls, 3)
  assert(back.truncated && back.next.page === 'next' && back.rows[0].provider === first.provider)
  const same = await receive(base, { etag: 'abc' }, async (_, c) => {
    assert.equal(c.etag, 'abc')
    return { code: 304, next: c }
  })
  assert.equal(same.rows.length, 0)
  for (const kind of ['X', 'Email', 'Manual', 'Candidate', 'Research'])
    await assert.rejects(receive({ ...base, kind }, {}, stub))
  assert.equal(calls, 3)
  console.log(
    'PASS bounded transport, XML, RSS, enclosures, deterministic filters, local midnight, YouTube identity, gated pagination, 304 and disabled adapters'
  )
  assert.equal((await tx(desk)).sources.length, 0)
  const src = await add(base),
    other = await add({
      ...base,
      name: 'Second publisher',
      endpoint: 'https://second.org/rss',
      topic: 'Industry',
    })
  const day = shift((await tx(desk)).settings.yesterday, -1)
  const release = (i) =>
    normalize(base, {
      provider: 'guid' + i,
      title: 'Café story ' + i,
      published: day + 'T15:' + String(i % 60).padStart(2, '0') + ':00Z',
      url: 'https://publisher.org/post/' + i,
      description: 'Release',
    })
  const rows = Array.from({ length: 101 }, (_, i) => release(i))
  const batch = (rows, etag = 'version1') => ({
    rows,
    code: 200,
    next: { etag },
    fetched: rows.length,
    bytes: 100,
    requests: 1,
    truncated: false,
    invalid: 0,
  })
  const r = await pull(
    src,
    batch([
      ...rows,
      rows[0],
      { ...release(102), published: null },
      { ...release(103), title: 'Sponsored café' },
    ])
  )
  assert.equal(r.normalized, 104)
  assert.equal(r.deduped, 1)
  assert.equal(r.excluded, 1)
  assert.equal(r.undated, 1)
  await pull(other, batch([rows[0]]))
  assert.equal((await read({ view: 'all' })).total, 103)
  assert.equal((await read({ view: 'all', q: 'cafe story 82', exact: true })).total, 1)
  const entry = (await read({ view: 'all', source: src.id, q: 'cafe story 0' })).items[0][0]
  await op('act', { id: entry.id, action: 'save' })
  const ids = await Promise.all([tx((s) => buildDay(s, day)), tx((s) => buildDay(s, day))])
  assert.equal(ids[0], ids[1])
  const edition = { view: 'edition', id: ids[0] }
  assert.equal((await read(edition)).total, 101)
  await op('act', { id: entry.id, action: 'Read', edition: ids[0] })
  assert((await read(edition)).positionPage)
  for (const action of ['reference', 'idea', 'research', 'reference', 'idea'])
    await op('act', { id: entry.id, action, note: 'Study the source' })
  const old = (await read({ view: 'saved' })).items[0][0]
  assert(old.document && old.idea && old.research)
  console.log(
    'PASS 101 releases, duplicates, shared origins, SQL search, concurrent edition, dated filing, pinned idea, research link and position'
  )
  await schedule(src)
  const job = await tx((s) => claim(s, src.id, 'Scheduled'))
  await assert.rejects(tx((s) => claim(s, src.id, 'Scheduled')))
  await assert.rejects(
    tx(async (s) => {
      await persist(s, job, batch([release(110)], 'lost'))
      throw Error('interrupted')
    })
  )
  const check = async () =>
    tx((s) => s.one('select * from news_sources where workspace=$1 and id=$2', src.id))
  assert.equal((await check()).cursor_data.etag, 'version1')
  await tx((s) =>
    s.rows(
      "update news_sources set expires=now()-interval '1 minute' where workspace=$1 and id=$2",
      src.id
    )
  )
  const change = await pull(
    src,
    batch(
      [{ ...rows[0], url: 'https://publisher.org/renamed', title: 'Café updated' }, release(110)],
      'v2'
    )
  )
  assert.equal(change.changed, 1)
  assert.equal(change.added, 1)
  const updated = (await read({ view: 'saved', source: src.id })).items[0][0]
  assert.equal(updated.state, 'Read')
  assert.equal(updated.item, old.item)
  assert.equal(updated.document, old.document)
  assert.equal((await read({ view: 'history', id: old.item })).total, 3)
  assert.equal((await read(edition)).total, 101)
  assert((await read(edition)).pending)
  const changed = await tx((s) => buildDay(s, day, true))
  assert.notEqual(changed, ids[0])
  assert.equal(await tx((s) => buildDay(s, day, true)), changed)
  assert.equal((await read({ view: 'edition', id: changed })).total, 102)
  await schedule(src)
  const repeated = await pull(src, batch([release(110)]))
  assert.equal(repeated.deduped, 1)
  await schedule(src)
  const fail = await pull(src, undefined, new FeedError('HTTP 429', 3600))
  assert.equal(fail.status, 'Rate limited')
  assert((await check()).due > new Date())
  await schedule(other)
  await tx((s) =>
    s.rows('update news_sources set cursor_data=$3 where workspace=$1 and id=$2', other.id, {
      checked: '2021-01-01',
      newest: '2021-01-01',
    })
  )
  assert.equal((await pull(other, batch([release(120)]))).status, 'Gap')
  await tx((s) => saveSource(s, { id: src.id, version: 1, config: { ...base, include: 'missing' } }))
  await pull(src, batch([rows[0]]))
  assert.equal((await read(edition)).total, 101)
  await tx((s) => s.rows('update news_settings set last_day=$2 where id=$1', shift(day, -2)))
  await tx(catchDays)
  await tx(catchDays)
  assert((await tx(desk)).editions.length >= 4)
  await assert.rejects(scoped(pool, { ...actor, ownerId: randomUUID() }, false, desk))
  const control = await add({ ...defaults, name: 'Manual only', mode: 'ALL' })
  await assert.rejects(
    op('capture', {
      source: control.id,
      data: {
        title: 'Bad',
        url: 'javascript:bad',
        published: '',
        author: '',
        category: '',
        tags: '',
        language: '',
        description: '',
      },
    })
  )
  for (const [i, action] of ['pause', 'resume', 'remove'].entries())
    await op('source', { id: control.id, action, version: i + 1 })
  await assert.rejects(op('source', { id: control.id, action: 'resume', version: 4 }))
  await tx((s) => install(s, true))
  await tx((s) => install(s, true))
  const installed = await tx(desk)
  assert.equal(installed.sources.length, starters.length + 3)
  assert.equal(installed.sources.filter((s) => s.status === 'Checking').length, 5)
  console.log(
    'PASS catalog idempotency, ' +
      starters.length +
      ' starters, pause/resume/removal and invalid manual reference'
  )
  const { permittedImage, smallPhoto } = require(path + 'news/transport')
  assert.throws(() => smallPhoto(Buffer.from('<svg onload="alert(1)">')))
  for (const u of [
    'https://127.0.0.1/private',
    'https://i.guim.co.uk/index.html',
    'https://i.guim.co.uk@localhost/img/media/s.jpg',
    'https://i.guim.co.uk.other.org/image.jpg',
  ])
    assert.throws(() => permittedImage(u))
  await assert.rejects(op('thumbnail', { id: randomUUID(), url: 'https://localhost' }))
  await assert.rejects(add({ ...base, thumbnails: true }))
  const { owner, client } = require(path + 'assistant/access')
  const issueGrant = (capabilities, who = actor, documents = []) =>
    scoped(pool, who, true, (s) =>
      owner(s, 'issue', {
        label: 'History fixture',
        permission: 'read',
        capabilities,
        whole: !documents.length,
        documents,
        folders: [],
      })
    )
  const call = (g, op, b) => client(pool, 'Bearer ' + g.token, 'newsletter_' + op, b)
  const full = ['news', 'planning', 'ideas', 'organize', 'documents', 'watch', 'news_file', 'commit']
  const g = await issueGrant(full)
  const narrow = await issueGrant([], actor, [old.document])
  const reader = await issueGrant(['news'])
  const range = { from: day, to: day }
  const otherOwner = (
    await pool.query(
      "insert into owners(login,display_name,password_digest) values('test2','Other','fixture') returning id"
    )
  ).rows[0].id
  const otherSpace = (
    await pool.query("insert into workspaces(owner_id,name) values($1,'Second') returning id", [
      otherOwner,
    ])
  ).rows[0].id
  const foreign = await issueGrant(full, { ownerId: otherOwner, workspaceId: otherSpace, name: 'Other' })
  await assert.rejects(call(narrow, 'editions', range))
  await assert.rejects(issueGrant(['news'], actor, [old.document]))
  const issues = await call(reader, 'editions', { ...range, allVersions: true, limit: 1 })
  assert(issues.next && issues.items[0].coverage.length)
  assert.equal(
    (await call(reader, 'editions', { ...range, allVersions: true, limit: 1, after: issues.next }))
      .items[0].id,
    changed
  )
  assert.equal(
    (await call(g, 'editions', { from: '2000-01-01', to: '2000-01-02' })).missingEditionDays.length,
    2
  )
  const search = { ...range, source: src.id, q: 'cafe', topic: 'Technology', edition: changed, limit: 4 }
  const page = await call(g, 'releases', search)
  assert(page.next && page.items.every((x) => x.included && x.url))
  const [a, b, c] = (
    await call(g, 'releases', { ...range, source: src.id, q: 'cafe', limit: 25 })
  ).items.slice(21)
  const cite = { observation: a.observation, edition: changed, version: a.editionVersion }
  assert.equal((await call(g, 'cite', cite)).url, a.url)
  await assert.rejects(call(g, 'cite', { ...cite, version: 99 }))
  await assert.rejects(call(foreign, 'cite', cite))
  await assert.rejects(call(foreign, 'releases', search))
  assert((await call(g, 'releases', { ...range, selection: 'excluded' })).items.length)
  assert((await call(g, 'releases', { ...range, selection: 'late' })).items.length)
  const today = installed.settings.today
  assert((await call(g, 'releases', { from: day, to: today, selection: 'undated' })).items.length)
  assert(
    (await call(g, 'coverage', { from: day, to: today })).items.some((x) => x.status === 'Rate limited')
  )
  const decision = {
    requestId: randomUUID(),
    observation: a.observation,
    important: true,
    base: 0,
    reason: 'Signal retained across restart',
  }
  await assert.rejects(call(reader, 'mark', decision))
  await assert.rejects(call(foreign, 'mark', decision))
  assert.equal((await call(g, 'mark', decision)).version, 1)
  assert.equal((await call(g, 'mark', decision)).version, 1)
  await assert.rejects(call(g, 'mark', { ...decision, requestId: randomUUID(), important: false }))
  await assert.rejects(call(g, 'releases', { ...search, after: page.next }))
  const mixed = {
    requestId: randomUUID(),
    title: 'One idea from two releases',
    sources: [
      { observation: a.observation, watchVersion: 1 },
      { observation: b.observation, watchVersion: 0 },
    ],
    note: 'Context',
  }
  await assert.rejects(call(reader, 'idea', mixed))
  await assert.rejects(call(foreign, 'idea', mixed))
  await assert.rejects(call(g, 'idea', { ...mixed, sources: [mixed.sources[0], mixed.sources[0]] }))
  const group = await call(g, 'idea', mixed)
  assert.equal((await call(g, 'idea', mixed)).id, group.id)
  assert.equal(
    (await tx((s) => s.one('select pins from ideas where workspace=$1 and id=$2', group.id))).pins
      .length,
    2
  )
  const solo = {
    requestId: randomUUID(),
    title: 'Unmarked idea',
    sources: [{ observation: c.observation }],
  }
  assert((await call(g, 'idea', solo)).id)
  assert.equal((await call(g, 'watch', {})).items.length, 1)
  await call(g, 'mark', { ...decision, requestId: randomUUID(), important: false, base: 1 })
  await assert.rejects(call(g, 'idea', { ...mixed, title: 'Stale', requestId: randomUUID() }))
  assert.equal((await read({ view: 'watch' })).total, 0)
  await call(g, 'mark', { ...decision, requestId: randomUUID(), base: 2 })
  const starred = (await read({ view: 'watch' })).items[0][0]
  assert(!starred.saved && starred.linkedIdeas.includes(group.id))
  const file = { observation: a.observation, requestId: randomUUID(), action: 'research' }
  assert.equal((await call(g, 'file', file)).document, starred.document)
  const target = { observation: a.observation }
  const write = { ...target, requestId: randomUUID(), base: 0, body: 'Owner-requested synthesis' }
  assert.equal((await call(g, 'story', target)).ideas[0].id, group.id)
  assert.equal((await call(reader, 'story', target)).ideas, undefined)
  await assert.rejects(call(foreign, 'story', target))
  await assert.rejects(call(reader, 'analyze', write))
  await assert.rejects(call(foreign, 'analyze', write))
  const note = await call(g, 'analyze', write)
  assert.equal(note.version, 1)
  assert.equal((await call(g, 'analyze', write)).id, note.id)
  await assert.rejects(call(g, 'analyze', { ...write, body: 'Stale', requestId: randomUUID() }))
  await op('analysis', { ...target, base: 1, body: 'Owner update' })
  const detail = (await read({ view: 'story', id: a.observation })).detail
  assert.equal(detail.revisions[1].url, a.url)
  assert.equal(detail.revisions[0].version, 2)
  assert.equal((await call(g, 'story', { ...target, before: 2 })).revisions.length, 1)
  assert.equal(
    (
      await read({
        view: 'latest',
        platform: 'RSS / Atom',
        source: src.id,
        from: day,
        to: day,
        state: 'Unread',
        important: true,
      })
    ).total,
    1
  )
  assert.equal((await read({ view: 'latest', saved: true, important: true })).total, 0)
  assert.equal((await read({ view: 'all', platform: 'YouTube', source: src.id })).total, 0)
  await assert.rejects(read({ view: 'all', from: today, to: day }))
  await assert.rejects(add({ ...base, minutes: 10 }))
  assert.equal(defaults.minutes, 30)
  const fast = await add({
    ...base,
    name: 'Today fixture',
    endpoint: 'https://publisher.org/latest',
    minutes: 10,
    rapid: true,
  })
  const current = {
    ...release(999),
    published: new Date().toISOString(),
    tags: 'web, energy',
    category: 'Morning',
  }
  await pull(
    fast,
    batch([current, { ...release(998), published: new Date(Date.now() + 3600000).toISOString() }])
  )
  const nowFilter = { view: 'latest', from: today, to: today, source: fast.id }
  for (const tag of ['energy', 'Morning']) assert.equal((await read({ ...nowFilter, tag })).total, 1)
  assert.equal((await read({ ...nowFilter, tag: 'ener' })).total, 0)
  assert.equal((await read(nowFilter)).total, 1)
  await tx((s) =>
    saveSource(s, {
      id: fast.id,
      version: 1,
      config: {
        ...base,
        name: 'Today fixture',
        endpoint: 'https://publisher.org/latest',
        minutes: 30,
        rapid: false,
      },
    })
  )
  assert.equal((await pull(fast, batch([current]))).deduped, 1)
  console.log(
    'PASS story detail, revisions, linked ideas, stale and unauthorized analysis, live filters and cadence gates'
  )
  const { editorialPage } = require(path + 'news/editorial')
  const at = new Date('2026-12-28T12:00:00Z')
  const origin = (id, source, keyword, hours, title) => ({
    item: id,
    id,
    source,
    topic: 'Technology',
    published: new Date(+at - hours * 3600000).toISOString(),
    data: { title },
    reason: 'Matched · title · ' + keyword,
  })
  const sample = [
    origin('a', 'one', 'security', 2, 'Security update'),
    origin('b', 'one', 'new', 3, 'New security fix'),
    origin('c', 'two', 'security', 4, 'Security news'),
    origin('d', 'three', 'jobs', 6, 'Developer jobs'),
    origin('e', 'four', 'other', 1, 'Other stories'),
    origin('f', 'five', 'security', 130, 'Security update'),
  ]
  const pageOf = (list, order = 'relevance') =>
    editorialPage(
      list.map((x) => [x]),
      at,
      order,
      1
    ).map(([x]) => [x.id, x.editorial.size])
  const sorted = pageOf(sample)
  assert.deepEqual(
    sorted.filter((x) => x[1] === 'High'),
    [
      ['a', 'High'],
      ['d', 'High'],
    ]
  )
  assert.deepEqual(
    sorted,
    pageOf([...sample].reverse().map((x) => ({ ...x, credit: 'example', important: true, saved: true })))
  )
  assert.deepEqual(
    pageOf(sample, 'newest').map((x) => x[0]),
    ['e', 'a', 'b', 'c', 'd', 'f']
  )
  assert.deepEqual(pageOf([sample[5]]), [['f', 'Normal']])
  assert.deepEqual(pageOf([origin('g', 'one', 'travel', 130, 'Travel notes')]), [['g', 'Brief']])
  assert.deepEqual(pageOf([]), [])
  assert.deepEqual(pageOf([sample[4]]), [['e', 'Normal']])
  const frozen = { view: 'latest', asOf: (await tx(desk)).clock.asOf.toISOString(), order: 'relevance' }
  const baseline = await read(frozen)
  const collectIds = async (params) => {
    const ids = []
    for (let page = 1; page <= Math.ceil(baseline.total / 12); page++)
      ids.push(...(await read({ ...params, page })).items.map((row) => row[0].item))
    return ids
  }
  const prior = await collectIds(frozen)
  assert.equal(new Set(prior).size, baseline.total)
  assert.equal((await read({ ...frozen, source: fast.id, tag: 'energy' })).total, 1)
  assert.equal((await read({ ...frozen, q: 'unknownvalue' })).total, 0)
  await assert.rejects(read({ ...edition, order: 'relevance' }))
  const press = await add({
    ...base,
    name: 'Engineering weekly',
    endpoint: 'https://publisher.org/engineering',
    include: 'security,developer,tools,api',
  })
  await pull(
    press,
    batch(
      [
        'Security fix for developer access tokens',
        'Developer notes from the infrastructure team',
        'Tools for testing offline applications',
        'API changes in the upcoming release',
      ].map((title, i) => ({
        ...release(2000 + i),
        title,
        description: '',
        published: new Date(Date.now() - (i + 1) * 3600000).toISOString(),
      }))
    )
  )
  assert.deepEqual(await collectIds(frozen), prior)
  const latest = await read({ view: 'latest', order: 'relevance' })
  assert.equal(latest.total, baseline.total + 4)
  assert.equal(latest.items[0][0].editorial.size, 'High')
  assert.equal(
    (await read({ view: 'latest', order: 'newest' })).items[0][0].item,
    (await read(nowFilter)).items[0][0].item
  )
  assert.equal((await read(edition)).total, 101)
  console.log(
    'PASS editorial hierarchy, diversity, no forced lead, chronological order, combined filters, stable pages and item IDs across new arrivals'
  )
  const restricted = installed.sources.find((x) => x.starter === 'The Guardian')
  await pull(restricted, batch([release(160)]))
  const personal = (await read({ view: 'all', source: restricted.id })).items[0][0]
  await assert.rejects(call(g, 'cite', { observation: personal.id }))
  await assert.rejects(call(g, 'story', { observation: personal.id }))
  await assert.rejects(op('analysis', { observation: personal.id, base: 0, body: 'Blocked' }))
  await assert.rejects(
    call(g, 'mark', { ...decision, requestId: randomUUID(), observation: personal.id })
  )
  assert.equal(
    (await call(g, 'releases', { ...range, source: restricted.id, selection: 'history' })).items.length,
    0
  )
  await tx((s) => owner(s, 'news-access', { id: g.id, capability: 'news', enabled: false }))
  await assert.rejects(call(g, 'watch', {}))
  await assert.rejects(call(g, 'mark', decision))
  await tx((s) => owner(s, 'revoke', { id: reader.id }))
  await assert.rejects(call(reader, 'editions', range))
  console.log(
    'PASS history pagination, frozen versions, stale cursors, coverage, search, isolation, grants, retries, mixed and unmarked ideas, pins, unmark, research and revocation'
  )
  assert.deepEqual(meters, { feed: 0, playlist: 0 })
  console.log(
    'PASS rolled back cursor, expired lease, gap, rate limit, title and URL update, stale policies, addendum, missed days, ownership, zero external requests'
  )
}
run()
  .catch((e) => {
    console.error(e.message, e.position, e.stack?.split('\n').slice(1, 10))
    process.exitCode = 1
  })
  .finally(() => pool.end())
