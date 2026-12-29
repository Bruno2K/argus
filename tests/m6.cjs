// Disposable databases and objects only. Never accept live service addresses or passwords.
const assert = require('node:assert/strict')
const { execFileSync, spawn } = require('node:child_process')
const { randomUUID } = require('node:crypto')
const fs = require('node:fs'),
  path = require('node:path')
const root = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'argus-m6-'))
const api = '../apps/api/dist/'
const { prepare, connect } = require(api + 'migrate'),
  { storageClient, prepareBucket } = require(api + 'storage')
const { encodePassword } = require(api + 'password')
const { buildApp } = require(api + 'app')
const { run } = require('../scripts/snapshot.cjs')
const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8', windowsHide: true }).trim()
const active = []
const origin = 'http://127.0.0.1:18238'
const password = process.argv.includes('--reading-preview')
  ? 'IsolatedReadingFixture'
  : process.argv.includes('--l12-preview')
    ? 'IsolatedL12Fixture'
    : randomUUID()
async function storage() {
  const secret = randomUUID().replaceAll('-', '')
  const container = (port, ...args) => {
    const id = docker('run', '--rm', '-d', '-p', '127.0.0.1::' + port, ...args)
    assert(/^[a-f0-9]{64}$/.test(id))
    active.push(id)
    return docker('port', id, '' + port)
      .split(':')
      .at(-1)
  }
  const db = container(
    5432,
    '-e',
    'POSTGRES_USER=argus',
    '-e',
    'POSTGRES_PASSWORD=' + secret,
    '-e',
    'POSTGRES_DB=argus_m6_test',
    'postgres:17-bookworm'
  )
  const objects = container(
    9000,
    '-e',
    'RUSTFS_VOLUMES=/data',
    '-e',
    'RUSTFS_ACCESS_KEY=sampleowner',
    '-e',
    'RUSTFS_SECRET_KEY=' + secret,
    '-e',
    'RUSTFS_CONSOLE_ENABLE=false',
    'rustfs/rustfs:1.1.0'
  )
  Object.assign(process.env, {
    ARGUS_NEWS_OFFLINE: '1',
    ARGUS_SAMPLE_IMPORT: 'isolated',
    DATABASE_URL: 'postgres://argus:' + secret + '@127.0.0.1:' + db + '/argus_m6_test',
    S3_HOST: '127.0.0.1',
    S3_PORT: objects,
    S3_ACCESS_KEY: 'sampleowner',
    S3_SECRET_KEY: secret,
  })
  for (let i = 0; i < 80; i++) {
    const p = connect()
    try {
      await p.query('select 1')
      await storageClient().bucketExists('argus-library')
      return
    } catch {
      await new Promise((r) => setTimeout(r, 300))
    } finally {
      await p.end()
    }
  }
  throw Error('Storage not ready')
}
let pool, app, web, browser, cookie
async function serve() {
  pool = connect()
  app = await buildApp({
    pool,
    origin,
    checkStorage: () => storageClient().statObject('argus-library', 'system/workspace-marker'),
  })
  await app.listen(31238, '127.0.0.1')
}
async function close() {
  await app?.close()
  await pool?.end()
  app = null
  pool = null
}
async function request(url, body, status, token) {
  const headers = token ? { authorization: 'Bearer ' + token } : { origin, cookie: cookie || '' }
  const r = await fetch(origin + '/api/' + url, {
    method: body ? 'POST' : 'GET',
    headers: { ...headers, 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  })
  if (status ? r.status !== status : !r.ok)
    throw Error(url + ' ' + r.status + ' ' + (await r.text()).slice(0, 200))
  if (url === 'login') cookie = r.headers.get('set-cookie').split(';')[0]
  if (r.headers.get('content-type')?.includes('pdf')) return Buffer.from(await r.arrayBuffer())
  return r.json()
}
const post = (op, b, status) => request('research/' + op, b, status)
const login = () => request('login', { login: 'bruno', password })
async function contracts({ report, first, detail, url, pdf }) {
  const base = first.seq
  const options = { provider: 'test', budget: 1, selected: [1] }
  await post('approve', { report, base: 1 }, 409)
  await post('assist', { report, base, options: { ...options, budget: 0 } }, 400)
  await post('assist', { report, base, options: { ...options, selected: [2] } }, 400)
  const oldFetch = global.fetch
  let external = 0
  global.fetch = (u, ...args) => {
    if (!String(u).startsWith(origin + '/')) {
      external++
      throw Error('Unexpected request')
    }
    return oldFetch(u, ...args)
  }
  try {
    await post('assist', { report, base, options: { ...options, provider: 'live' } }, 400)
  } finally {
    global.fetch = oldFetch
  }
  assert.equal(external, 0)
  const next = async (op, b = {}, status) =>
    post(op, { report, base: (await detail()).seq, ...b }, status)
  await next('assist', { options })
  await next('cancel')
  await next('run', {}, 400)
  await next('assist', { options })
  await next('run')
  assert.match((await detail()).data.pending.text, /Test proposal/)
  await next('reject')
  assert.equal((await detail()).data.conclusion, first.data.conclusion)
  const client = {
    whole: true,
    label: 'Fixture client',
    capabilities: ['news', 'history', 'suggestions'],
    permission: 'read',
    folders: [],
    documents: [],
  }
  const grant = await request('assistant/issue', client)
  const invoke = (op, b, status) => request('client/research_' + op, b, status, grant.token)
  await invoke('read', { report }, 403)
  const permit = (enabled) =>
    request('assistant/news-access', { id: grant.id, capability: 'research', enabled })
  await permit(true)
  const rpc = spawn(process.execPath, ['scripts/argus-check.mjs', '--call'], {
    windowsHide: true,
    env: { ...process.env, ARGUS_TEST_PORT: '18238', ARGUS_CLIENT_SECRET: grant.token },
  })
  let output = ''
  rpc.stdout.on('data', (part) => (output += part))
  rpc.stderr.pipe(process.stderr)
  rpc.stdin.end(JSON.stringify({ operation: 'research_read', args: { report } }) + '\n')
  const [status] = await require('node:events').once(rpc, 'close')
  assert.equal(status, 0)
  assert.equal(JSON.parse(output).data.history[0].report, report)
  assert.equal((await invoke('read', { report })).history[0].report, report)
  const propose = async () => {
    const args = {
      report,
      base: (await detail()).seq,
      requestId: randomUUID(),
      text: 'Review trial evidence before adoption.',
    }
    const x = await invoke('propose', args)
    assert.deepEqual(x, await invoke('propose', args))
    await invoke('propose', { ...args, requestId: randomUUID() }, 409)
  }
  await propose()
  await permit(false)
  await next('accept', {}, 409)
  await next('reject')
  await permit(true)
  await propose()
  await next('accept')
  assert(!(await detail()).data.approved)
  const findings = {
    claims: Array.from({ length: 22 }, (_, i) => ({
      ref: 1,
      text:
        'Trial ' +
        (i + 1) +
        ' · ' +
        'This is a deliberately long labeled fixture for pagination. '.repeat(8),
    })),
    conflicts: 'Counterexample: extra review time.',
    limitations: 'One artificial example only.',
    conclusion: 'New conclusion: require a measured pilot.',
  }
  await next('save', { findings })
  const { seq } = await next('approve')
  const longer = await request('research/' + report + '/' + seq + '/pdf')
  fs.writeFileSync(path.join(root, 'long.pdf'), longer)
  assert.deepEqual(await request(url), pdf)
  await request('research/' + report + '/1/pdf', undefined, 404)
  const session = cookie
  cookie = ''
  await request(url, undefined, 401)
  cookie = session
  console.log(
    'PASS stale base, no-network gate, budget, cancellation, test review, denied/revoked access, agent retry, immutable private PDFs'
  )
  return grant
}
async function migration(unrelated) {
  const modified = '2026-12-01T12:00:00.000Z'
  const md = (path, text) => ({ path, text, modified })
  const img = {
    path: 'sample.png',
    modified,
    data: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=',
  }
  const before = await request('library')
  const files = [
    md('Edited 11111111111111111111111111111111.md', '# Edited sample'),
    md('Linked.md', '# Referenced sample\n[page](Media.md)'),
    md('Media.md', '# Attachment\n![image](sample.png)'),
    img,
    md('Safe.md', '# Unchanged'),
  ]
  const sample = { format: 'Notion', files }
  const conflict = md('Unsupported.md', '# ' + before.docs[0].title + '\n<table>\n[broken](missing.md)')
  for (const format of ['Markdown', 'Notion']) {
    const p = await post('preview', { format, files: [...files, conflict] })
    const issue = p.pages.find((x) => x.path === conflict.path)
    assert(issue.broken.length && issue.duplicates.length && issue.unsupported.length && p.blocked)
    assert.equal(p.pages.find((x) => x.path === 'Media.md').media[0], img.path)
  }
  assert.deepEqual(await request('library'), before)
  const { batch } = await post('preview', sample)
  const args = { batch, sample }
  await post('import', { batch, sample: { ...sample, files: [...files, conflict] } }, 409)
  const result = await post('import', args)
  assert.deepEqual(await post('import', args), result)
  const [edited, linked, media, clean] = result.records
  const attachment = (await request('library/doc/' + media.id)).rev.body.content.at(-1).attrs.file
  await request('library/rename-document', { id: edited.id, title: 'Owner edit' })
  const editedBody = (await request('library/doc/' + edited.id)).rev.body
  editedBody.content[0].content[0].text = 'User updated the imported document.'
  const draft = { id: edited.id, base: 1, seq: 1, draft: randomUUID() }
  await request('library/save', { ...draft, schema: 1, body: editedBody })
  await request('library/publish', { ...draft, label: 'Owner edit' })
  await request('library/relate', { id: unrelated, target: linked.id, kind: 'References' })
  const undo = await post('undo', { batch })
  await post('import', args, 409)
  assert.deepEqual(undo.archived, [clean.id])
  assert.equal(undo.conflicts.length, 3)
  assert.deepEqual(await post('undo', { batch }), undo)
  const after = await request('library')
  assert(after.docs.some((d) => d.id === edited.id && d.title === 'Owner edit' && d.head === 2))
  assert(after.docs.some((d) => d.id === linked.id))
  assert(after.docs.some((d) => d.id === unrelated))
  assert.equal(
    (await fetch(origin + '/api/library/files/' + attachment, { headers: { cookie } })).status,
    200
  )
  console.log(
    'PASS both previews, no library writes, blocked mismatch, idempotent retry and undo, edited/external/transitive attachment retained'
  )
}
async function bridgeTest(details, pin, observation, restricted, ownerReport) {
  const grant = await request('assistant/issue', {
    whole: true,
    label: 'Bridge fixture',
    permission: 'read',
    folders: [],
    documents: [],
    capabilities: ['documents', 'organize', 'history', 'news', 'suggestions'],
  })
  const invoke = (op, args, status) => request('client/research_' + op, args, status, grant.token)
  async function tool(op, args) {
    const rpc = spawn(process.execPath, ['scripts/argus-check.mjs', '--call'], {
      windowsHide: true,
      env: { ...process.env, ARGUS_TEST_PORT: '18238', ARGUS_CLIENT_SECRET: grant.token },
    })
    let output = ''
    rpc.stdout.on('data', (part) => (output += part))
    rpc.stderr.pipe(process.stderr)
    rpc.stdin.end(JSON.stringify({ operation: 'research_' + op, args }) + '\n')
    const [status] = await require('node:events').once(rpc, 'close')
    assert.equal(status, 0, op)
    return JSON.parse(output).data
  }
  const permit = (capability, enabled = true) =>
    request('assistant/news-access', { id: grant.id, capability, enabled })
  const start = { ...details, refs: [pin], requestId: randomUUID() }
  await invoke('start', start, 403)
  await permit('research')
  const news = { ...details, refs: [], observation, requestId: randomUUID() }
  await invoke('start', news, 403)
  await permit('news_file')
  await invoke('start', { ...news, observation: restricted }, 404)
  await invoke('start', { ...start, refs: [{ ...pin, document: randomUUID() }] }, 404)
  await invoke('start', { ...start, refs: [{ ...pin, anchor: randomUUID() }] }, 400)
  assert.equal((await tool('start', news)).seq, 1)
  const x = await tool('start', start)
  assert.deepEqual(await tool('start', start), x)
  const save = {
    report: x.report,
    base: x.seq,
    requestId: randomUUID(),
    findings: {
      claims: [{ ref: 1, text: 'Fixture claim' }],
      conflicts: 'Unknown',
      limitations: 'Metadata',
      conclusion: 'Draft',
    },
  }
  await invoke('save', { ...save, report: ownerReport }, 403)
  await invoke('save', { ...save, approved: true }, 400)
  await invoke(
    'save',
    { ...save, findings: { ...save.findings, claims: [{ ref: 2, text: 'Invalid' }] } },
    400
  )
  const y = await tool('save', save)
  assert.equal(y.seq, 2)
  assert.deepEqual(await tool('save', save), y)
  await invoke('save', { ...save, requestId: randomUUID() }, 409)
  await invoke('save', { ...save, base: 2 }, 409)
  const { history } = await tool('read', { report: x.report })
  assert.equal(history[0].data.conclusion, 'Draft')
  assert.equal(history[0].data.refs[0].anchor, pin.anchor)
  assert(!history[0].data.approved)
  if (process.argv.includes('--reading-preview') || process.argv.includes('--narrative')) {
    await require('./research-narrative.cjs')({
      root,
      post,
      request,
      permit,
      invoke,
      tool,
      save,
      restricted,
      observation,
      history,
      pin,
    })
  }
  await permit('research', false)
  await invoke('save', save, 403)
  const events = (await request('assistant')).events
  for (const action of ['research_start', 'research_save'])
    for (const allowed of [true, false])
      assert(events.some((e) => e.action === action && e.allowed === allowed))
  console.log(
    'PASS stdio start/news/save/read, retries, stale and altered requests, scope, owner boundaries, restricted and foreign pins, audit'
  )
}
async function main() {
  console.log(root)
  await storage()
  const init = connect()
  await prepare(init, await encodePassword(password))
  await prepareBucket(storageClient())
  await require(api + 'news/editions').startNews(init)
  await init.end()
  await serve()
  web = spawn(process.execPath, ['scripts/web.mjs'], {
    env: { ...process.env, APP_ORIGIN: origin, WEB_PORT: '18238', API_URL: 'http://127.0.0.1:31238' },
    windowsHide: true,
    stdio: 'inherit',
  })
  for (let i = 0; i < 40; i++) {
    if (web.exitCode !== null) throw Error('Test port in use')
    try {
      if ((await fetch(origin)).ok) break
    } catch {}
    await new Promise((r) => setTimeout(r, 100))
  }
  if (process.argv.includes('--l12') || process.argv.includes('--l12-preview')) {
    await request('workspace-search?q=fixture', undefined, 401)
    await login()
    return require('./l12-search.cjs')({
      request,
      root,
      preview: process.argv.includes('--l12-preview'),
    })
  }
  if (process.argv.includes('--l13')) {
    await login()
    return require('./l13-journey.cjs')({ request, api })
  }
  await post('list', {}, 401)
  await login()
  const { defaults } = require(api + 'news/model')
  const source = await request('news/source', {
    config: { ...defaults, name: 'Isolated SDLC video fixture', mode: 'ALL' },
  })
  const day = (await request('news')).settings.yesterday
  await request('news/capture', {
    source: source.id,
    data: {
      title: 'AI-driven SDLC video · labeled fixture',
      url: 'https://example.org/sdlc',
      published: day + 'T15:00:00Z',
      author: 'Fixture',
      tags: '',
      language: 'en',
      description: '',
      category: 'Training',
    },
  })
  const observation = (await request('news/browse', { view: 'all' })).items[0][0].id
  const edition = (await request('news/build', { day })).id
  await request('news/act', { id: observation, edition, action: 'save' })
  const filed = await request('news/act', { id: observation, action: 'reference' })
  const lib = await request('library/doc/' + filed.document)
  const pin = {
    document: filed.document,
    version: 1,
    anchor: lib.rev.body.content[0].attrs.id,
    note: 'Permitted fixture metadata',
  }
  const details = {
    topic: 'Delivery',
    question: 'What is supported?',
    scope: 'Metadata only',
    output: 'Report',
  }
  await post('start', { ...details, refs: [{ ...pin, anchor: randomUUID() }] }, 400)
  const passage = await post('start', { ...details, refs: [pin] })
  const document = await post('start', { ...details, refs: [{ ...pin, anchor: undefined }] })
  assert.notEqual(passage.report, document.report)
  await post('start', { ...details, observation: randomUUID(), refs: [] }, 404)
  await request('news/capture', {
    source: source.id,
    data: {
      title: 'Personal fixture',
      url: 'https://www.theguardian.com/world/test',
      published: day + 'T16:00:00Z',
      author: 'Fixture',
      tags: '',
      language: 'en',
      description: '',
      category: 'Testing',
    },
  })
  const restricted = (await request('news/browse', { view: 'all', q: 'Personal' })).items[0][0]
  await post('start', { ...details, observation: restricted.id, refs: [] }, 400)
  console.log('PASS session guard, saved reference, pin, invalid anchor and missing observation')
  if (process.argv.some((a) => ['--bridge-only', '--reading-preview', '--narrative'].includes(a)))
    return bridgeTest(details, pin, observation, restricted.id, passage.report)
  const executablePath = process.env.ARGUS_HEADLESS_SHELL
  browser = await require('playwright').chromium.launch({ executablePath, headless: true })
  const page = await browser.newPage()
  page.setDefaultTimeout(7000)
  page.on('console', (msg) => {
    if (msg.type() === 'error') console.log(msg.text().slice(0, 200))
  })
  page.on('pageerror', (e) => console.error(e.message))
  page.on('response', (r) => {
    if (r.status() >= 400 && r.status() !== 401) console.log('UI', r.url(), r.status())
  })
  const button = (name) => page.getByRole('button', { name, exact: true })
  const link = (name) => page.getByRole('link', { name, exact: true })
  const label = (name) => page.getByLabel(name, { exact: true })
  await page.goto(origin)
  await label('Username').fill('bruno')
  await page.locator('#password').fill(password)
  await button('Sign in').click()
  await link('Research').click()
  await link('New request').click()
  await label('Topic').waitFor()
  await page.goto(origin + '/#/newsletters?tab=story&id=' + observation)
  await link('Research this story').press('Enter')
  await label('Topic').fill('SDLC review')
  await label('Question').fill('Can the AI-driven SDLC fixture support a pilot?')
  await label('Scope').fill('Synthetic metadata only. No transcript or model.')
  await button('Start research').press('Enter')
  await label('Claim 1').fill('The fixture identifies a video about the SDLC.')
  await label('Conflicting evidence').fill('No comparison group. Delivery time may increase.')
  await label('Limitations').fill('Metadata cannot establish productivity.')
  await label('Conclusion').fill('Measure before adopting.')
  await button('Save revision').click()
  await button('Review').click()
  await button('Approve & freeze PDF').click()
  await page.getByRole('link', { name: 'PDF', exact: true }).waitFor()
  await button('Review').click()
  await label('Idea title').fill('SDLC evidence pilot')
  await button('Propose idea').click()
  await link('Open proposed idea').waitFor()
  await button('Read').click()
  const report = new URLSearchParams(page.url().split('?')[1]).get('report')
  const detail = async () => (await post('list', { report })).history[0]
  const first = await detail()
  assert(first.data.idea)
  const url = 'research/' + report + '/' + first.data.approved + '/pdf'
  const pdf = await request(url)
  fs.writeFileSync(path.join(root, 'approved.pdf'), pdf)
  assert.equal((await request('news/story', { observation })).ideas[0].id, first.data.idea)
  assert.equal((await post('list', { thread: first.data.thread })).rows[0].report, report)
  for (const [width, height] of [
    [1440, 900],
    [820, 1080],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height })
    for (const theme of ['Dark theme', 'Light theme']) {
      await button(theme).click()
      assert(
        await page.evaluate(
          () =>
            document.documentElement.scrollWidth <= innerWidth &&
            [...document.querySelectorAll('.research section')].every(
              (x) => x.scrollWidth <= x.clientWidth + 1
            )
        )
      )
      await page.screenshot({ path: path.join(root, width + '-' + theme + '.png'), fullPage: true })
    }
  }
  await page.getByRole('link', { name: '[1]', exact: true }).press('Enter')
  await link('Research passage').waitFor()
  await link('Research passage').click()
  await label('Evidence note').waitFor()
  await page.goto(origin + '/#/documents?folder=' + first.data.thread)
  await page.getByRole('link', { name: /Open thread reports/ }).click()
  await page.getByRole('link', { name: /support a pilot/ }).click()
  await link('Open proposed idea').click()
  await page.getByText('SDLC evidence pilot', { exact: true }).first().waitFor()
  await page.goto(origin + '/#/research?adoption=1')
  await button('Preview folder').waitFor()
  const folder = path.join(root, 'sample')
  fs.mkdirSync(folder)
  fs.writeFileSync(path.join(folder, 'test.md'), '# Preview\n[missing](gone.md)')
  await page.locator('input[type=file]').setInputFiles(folder)
  await button('Preview folder').click()
  await page.getByText(/Broken links/).waitFor()
  await browser.close()
  browser = null
  console.log(
    'PASS authenticated entry, keyboard, report, source, thread, idea, 3 sizes both themes, folder UI'
  )
  const result = await contracts({ report, first, detail, url, pdf })
  await migration(filed.document)
  const snap = path.join(root, 'backup')
  const hash = (await run('create', snap)).manifest
  await close()
  await storage()
  process.env.ARGUS_EMPTY_RESTORE = 'YES'
  const t = Date.now()
  console.log(await run('restore', snap, hash), 'ms', Date.now() - t)
  await assert.rejects(run('restore', snap, hash), /nonempty/)
  await serve()
  await request('session', undefined, 401)
  await request('client/research_read', {}, 401, result.token)
  await login()
  assert.deepEqual(await request(url), pdf)
  assert.equal((await request('news/story', { observation })).ideas[0].id, first.data.idea)
  assert((await request('news/browse', { view: 'edition', id: edition })).items[0][0].saved)
  console.log(
    'PASS empty restore, existing target refusal, sessions and client keys rejected, original chain and PDF'
  )
}
main()
  .catch((e) => {
    console.error(e)
    process.exitCode = 1
  })
  .finally(async () => {
    await browser?.close()
    web?.kill()
    await close()
    for (const id of active.reverse()) docker('stop', '-t', '2', id)
  })
