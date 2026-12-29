import { test, expect } from '@playwright/test'
import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
test('Newsletters calendar, search, triage, source controls and library handoff', async ({
  page,
  baseURL,
}, info) => {
  test.skip(baseURL !== 'http://127.0.0.1:18238', 'Isolated fixture only')
  test.setTimeout(150000)
  page.setDefaultTimeout(6000)
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
  const label = (name: string) => page.getByLabel(name, { exact: true })
  const api = async (op: string, body?: object, status = body ? 200 : 200) => {
    const r = await page.request.fetch('/api/' + op, {
      method: body ? 'POST' : 'GET',
      headers: { origin: baseURL! },
      data: body,
    })
    expect(r.status(), op).toBe(status)
    return r.json()
  }
  await api('news', undefined, 401)
  await api('news/browse', { view: 'all' }, 401)
  await page.goto('/')
  await label('Username').fill('bruno')
  await page.locator('#password').fill(process.env.SAMPLE_PASSWORD!)
  await click('Sign in')
  await expect(page.locator('.hero')).toBeVisible()
  if (await page.getByRole('button', { name: 'Open menu' }).isVisible()) await click('Open menu')
  await page.getByRole('link', { name: 'Newsletters', exact: true }).click()
  const nav = (name: string) =>
    page
      .getByRole('navigation', { name: 'Newsletters' })
      .getByRole('link', { name, exact: true })
      .click()
  const modal = page.getByRole('dialog')
  const screen = async (name: string) => {
    for (const dark of [false, true]) {
      if ((await page.locator('html').evaluate((el) => el.classList.contains('dark'))) !== dark)
        await click(dark ? 'Dark theme' : 'Light theme')
      await page.evaluate(() => document.fonts.ready)
      if (name === 'editorial-wide')
        await page.locator('.editorial').evaluate((el) => el.scrollIntoView({ block: 'start' }))
      if (name === 'brief')
        await page
          .locator('[data-size=Brief]')
          .first()
          .evaluate((el) => el.scrollIntoView({ block: 'start' }))
      expect(
        await page.evaluate(
          () =>
            document.documentElement.scrollWidth <= innerWidth &&
            [...document.querySelectorAll('.news .panel,.news .pfilters,.news .ptabs')].every(
              (x) => x.scrollWidth <= x.clientWidth + 1
            )
        ),
        name
      ).toBeTruthy()
      if (process.env.SHOTS)
        await page.screenshot({
          path:
            process.env.SHOTS +
            '/' +
            info.project.name +
            '-' +
            name +
            '-' +
            (dark ? 'dark' : 'light') +
            '.png',
        })
    }
  }
  await page.goto('/')
  await expect(page.locator('.newsStrip a').first()).toBeVisible()
  await screen('headlines')
  await page.locator('.newsStrip a').first().click()
  await expect(page.getByRole('heading', { name: 'Analysis' })).toBeVisible()
  await nav('Latest')
  await expect(page.locator('.liveInfo')).toContainText('Last 7 days')
  await expect(page.locator('.storyMore').first()).toBeVisible()
  const layout = page.locator('.pageStories.editorial')
  const order = label('Story order')
  await expect(order).toHaveValue('relevance')
  await expect(layout.locator('[data-size=High]')).toHaveCount(1)
  await expect(layout.locator('[data-size=Normal]').first()).toBeVisible()
  await expect(layout.locator('[data-size=Brief]').first()).toBeVisible()
  await screen('latest')
  const why = layout.locator('summary').first()
  await why.press('Enter')
  await expect(layout.getByText(/Security in title/)).toBeVisible()
  await screen('estimate')
  await why.press('Enter')
  const lead = await layout.locator('article').first().getAttribute('id')
  await order.selectOption('newest')
  await expect(layout.locator('article').first()).toHaveAttribute('data-size', 'Normal')
  await order.selectOption('relevance')
  await expect(layout.locator('article').first()).toHaveAttribute('id', lead!)
  await layout.locator('[data-size=Brief]').first().scrollIntoViewIfNeeded()
  await screen('brief')
  if (info.project.name === 'tablet') {
    await page.setViewportSize({ width: 1180, height: 820 })
    await layout.evaluate((el) => el.scrollIntoView({ block: 'start' }))
    await screen('editorial-wide')
    await page.setViewportSize({ width: 820, height: 1080 })
  }
  const brief = layout.locator('[data-size=Brief]').first()
  await expect(brief.locator('.storyText')).toHaveCount(0)
  await expect(brief.locator('.storyMore')).toBeVisible()
  const sizes = await layout
    .locator('article')
    .evaluateAll((nodes) =>
      Object.fromEntries(
        nodes.map((el) => [
          el.dataset.size,
          parseFloat(getComputedStyle(el.querySelector('h3')!).fontSize),
        ])
      )
    )
  expect(sizes.High).toBeGreaterThan(sizes.Normal)
  expect(sizes.Normal).toBeGreaterThan(sizes.Brief)
  if (process.env.EDITORIAL_ONLY === '1') return
  await nav('All releases')
  await page.locator('.newsFilters summary').click()
  await label('Platform').selectOption('RSS / Atom')
  await label('Important only').check()
  await expect(page.locator('article')).toHaveCount(1)
  expect(await label('Platform').evaluate((el) => el.clientWidth)).toBeGreaterThanOrEqual(195)
  await screen('discovery')
  await page.locator('.storyMore').press('Enter')
  await expect(page.getByRole('heading', { name: 'Analysis' })).toBeVisible()
  await expect(page.getByText('One idea from two releases', { exact: true })).toBeVisible()
  await click('Revise analysis')
  const body = 'Review ' + info.project.name
  await page.getByRole('textbox', { name: 'Your analysis' }).fill(body)
  await click('Save analysis')
  await expect(page.getByText(body, { exact: true })).toBeVisible()
  await page.reload()
  await expect(page.getByText(body, { exact: true })).toBeVisible()
  await screen('story')
  await nav('Daily edition')
  const d = await api('news')
  const issue = d.editions.find((x: any) => x.total === 102)
  expect(issue).toBeTruthy()
  await click('Editions')
  await label('Edition history').selectOption(issue.id)
  await expect(page.getByText('102 releases · Oldest first')).toBeVisible()
  await screen('edition')
  const titleFor = (name: string) => name + ' ' + info.project.name
  const rows = page.locator('.news article')
  const snapshot = () =>
    rows.evaluateAll((nodes) =>
      nodes.map((el) => [
        el.querySelector('.storyStar')?.getAttribute('aria-pressed'),
        el.querySelector('.storyTools button')?.getAttribute('aria-pressed'),
        el.querySelector('select')?.value,
      ])
    )
  const createFrom = async (indices: number[], name: string) => {
    const before = await snapshot()
    await click('Select stories')
    for (const i of indices) await rows.nth(i).getByRole('checkbox').check()
    await click('Create idea')
    await label('Idea title').fill(titleFor(name))
    await label('Context (optional)').fill('One synthesis, original sources')
    await click('Capture idea')
    await expect(modal).toHaveCount(0)
    await expect(page.getByRole('link', { name: 'Open Ideas' })).toBeVisible()
    expect(await snapshot()).toEqual(before)
  }
  await expect(rows).toHaveCount(12)
  const n = 2 + ['desktop', 'tablet', 'phone'].indexOf(info.project.name)
  await expect(rows.nth(n + 4).locator('.storyStar')).toHaveAttribute('aria-pressed', 'false')
  await createFrom([n + 4], 'Daily single')
  const star = rows.nth(n).locator('.storyStar')
  await star.focus()
  await page.keyboard.press('Enter')
  await expect(star).toHaveAttribute('aria-pressed', 'true')
  await createFrom([n, n + 4], 'Daily mixed')
  await rows.nth(n).getByRole('button', { name: 'Sources and library actions' }).click()
  await label('Why it matters (optional)').fill(titleFor('Focus'))
  await click('Update reason')
  await expect(modal).toHaveCount(0)
  await nav('Watchlist')
  await expect(page.getByText('Signal retained across restart')).toBeVisible()
  await screen('watch')
  await label('Search metadata').fill(titleFor('Focus'))
  await click('Search')
  await expect(rows).toHaveCount(1)
  await click('Remove from Watchlist')
  await expect(rows).toHaveCount(0)
  await nav('All releases')
  await expect(rows).toHaveCount(12)
  await createFrom([5, 6], 'All releases unmarked')
  await nav('Daily edition')
  await click('Editions')
  await label('Edition history').selectOption(issue.id)
  await expect(page.getByText('102 releases · Oldest first')).toBeVisible()
  if (info.project.name === 'tablet') {
    const size = page.viewportSize()!
    await page.setViewportSize({ width: 1194, height: 834 })
    await screen('wide')
    await page.setViewportSize(size)
  }
  const start = page.locator('article').first()
  const originalLink = start.getByRole('link').first()
  await expect(originalLink).toHaveAttribute('rel', 'noopener noreferrer')
  await expect(originalLink).toHaveAttribute('target', '_blank')
  await expect(originalLink).toHaveAttribute('href', /^https:\/\//)
  const more = start.getByRole('button', { name: 'Sources and library actions' })
  await more.focus()
  await page.keyboard.press('Enter')
  await expect(modal).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(modal).toHaveCount(0)
  await expect(more).toBeFocused()
  if (info.project.name === 'tablet') {
    const swipe = async (x: number, end: number) => {
      const label = start.locator('.sectionName')
      await label.dispatchEvent('touchstart', { touches: [{ clientX: x, clientY: 100, identifier: 1 }] })
      await label.dispatchEvent('touchend', {
        changedTouches: [{ clientX: end, clientY: 104, identifier: 1 }],
      })
    }
    await swipe(500, 200)
    await expect(page.getByText('2 / 9', { exact: true })).toBeVisible()
    await swipe(200, 500)
    await expect(page.getByText('1 / 9', { exact: true })).toBeVisible()
  }
  await click('Next')
  await expect(page.getByText('2 / 9', { exact: true })).toBeVisible()
  await click('Previous')
  await expect(page.getByText('1 / 9', { exact: true })).toBeVisible()
  await click('Search')
  await page.getByText('Filters', { exact: true }).click()
  await label('Topic filter').selectOption('Technology')
  await label('Exact phrase').check()
  await expect(page.getByText('Filters · Applied')).toBeVisible()
  await label('Search metadata').fill('cafe story 82')
  await click('Search')
  await expect(page.locator('.news article')).toHaveCount(1)
  await page.locator('article select').selectOption('Watched')
  await expect(page.locator('article select')).toHaveValue('Watched')
  const mark = page.locator('article .storyTools button[aria-pressed]')
  if ((await mark.getAttribute('aria-pressed')) === 'false') await mark.click()
  await expect(mark).toHaveAttribute('aria-pressed', 'true')
  await more.click()
  await click('Resume here')
  await expect(modal).toHaveCount(0)
  await page.reload()
  await click('Continue reading')
  await expect(page.locator('article:focus')).toContainText('Café story 82')
  await expect(page.locator('article:focus select')).toHaveValue('Watched')
  await nav('Saved')
  await expect(page.getByRole('heading', { name: /Café story 82/ })).toBeVisible()
  await nav('Sources')
  await label('Search sources').fill('Local publisher')
  await expect(page.getByText('Local publisher', { exact: true })).toBeVisible()
  await screen('sources')
  await click('Add source')
  const source = 'Notebook ' + info.project.name
  await label('Source name').fill(source)
  await label('Adapter').selectOption('Manual')
  await click('Save source')
  await expect(modal).toHaveCount(0)
  await label('Search sources').fill(source)
  const src = page.locator('.news .panel').filter({ hasText: source })
  await src.getByText('Add reference', { exact: true }).click()
  await label('Public HTTPS URL').fill('https://example.org/' + info.project.name)
  await label('Title').fill(source)
  await click('Record reference')
  await expect(modal).toHaveCount(0)
  await nav('All releases')
  await label('Selection').selectOption('undated')
  await label('Search metadata').fill(source)
  await page.locator('.reader form').getByRole('button', { name: 'Search', exact: true }).click()
  await expect(page.locator('article')).toHaveCount(1)
  await click('Sources and library actions')
  await click('Revise reference')
  await label('Title').fill(source + ' revised')
  await click('Record reference')
  await expect(modal).toHaveCount(0)
  await expect(page.locator('article')).toContainText('revised')
  await nav('Sources')
  await label('Search sources').fill('PostgreSQL')
  await click('Set up')
  await click('Use suggested feed')
  await expect(label('RSS or Atom URL')).toHaveValue('https://www.postgresql.org/news.rss')
  await expect(label('I have permission to fetch public metadata at no charge.')).not.toBeChecked()
  await page.keyboard.press('Escape')
  await nav('Coverage')
  await expect(page.getByText('Collection runs')).toBeVisible()
  await screen('coverage')
  const saved = await api('news/browse', { view: 'saved' })
  const e = saved.items.flat().find((x: any) => x.document)
  expect(e.idea && e.research).toBeTruthy()
  const grant = await api(
    'assistant/issue',
    {
      label: 'Reference check',
      whole: true,
      capabilities: ['planning', 'ideas', 'organize', 'documents', 'commit'],
      permission: 'read',
      folders: [],
      documents: [],
    },
    201
  )
  await page.goto('/#/assistant?tab=access')
  const client = page
    .locator('.line')
    .filter({ hasText: 'Reference check · ' + grant.id.slice(0, 8) })
    .filter({ has: page.getByText('Permissions and scope', { exact: true }) })
  await client.getByText('Permissions and scope', { exact: true }).click()
  for (const name of ['Read newsletter history', 'Manage Watchlist', 'File newsletter references']) {
    const allow = 'Allow · ' + name
    await client.getByRole('button', { name: allow, exact: true }).click()
    await client.getByRole('button', { name: 'Confirm · ' + allow, exact: true }).click()
    await expect(client.getByRole('button', { name: 'Remove · ' + name, exact: true })).toBeVisible()
  }
  await screen('client')
  const mcp = (operation: string, args: object) => {
    const r = spawnSync(
      process.execPath,
      [resolve(process.env.ARGUS_TEST_SOURCE!, 'scripts/argus-check.mjs'), '--call'],
      {
        env: { ...process.env, ARGUS_TEST_PORT: '18238', ARGUS_CLIENT_SECRET: grant.token },
        windowsHide: true,
        timeout: 14000,
        encoding: 'utf8',
        input: JSON.stringify({ operation, args }) + '\n',
      }
    )
    expect(r.status).toBe(0)
    return JSON.parse(r.stdout).data
  }
  const dates = { from: issue.day, to: issue.day }
  const edition = mcp('newsletter_editions', dates).items.find((v: any) => v.id === issue.id)
  expect(edition.version).toBe(issue.version)
  const stories = mcp('newsletter_releases', { ...dates, edition: issue.id, limit: 12 })
  const w = mcp('newsletter_watch', {}).items[0]
  const infoBefore = mcp('newsletter_story', { observation: w.observation })
  expect(infoBefore.ideas.length).toBeGreaterThan(0)
  const amendment = {
    requestId: randomUUID(),
    observation: w.observation,
    base: infoBefore.revisions[0].version,
    body: 'Cited ' + info.project.name,
  }
  const wrote = mcp('newsletter_analyze', amendment)
  expect(mcp('newsletter_analyze', amendment).id).toBe(wrote.id)
  expect(mcp('newsletter_story', { observation: w.observation }).revisions[0].body).toBe(amendment.body)
  const u = stories.items.find((v: any) => !v.important && v.url)
  expect(
    mcp('newsletter_cite', { observation: u.observation, edition: issue.id, version: issue.version }).url
  ).toBe(u.url)
  expect(
    mcp('newsletter_idea', {
      requestId: randomUUID(),
      title: titleFor('MCP mixed'),
      sources: [{ observation: w.observation }, { observation: u.observation }],
    }).id
  ).toBeTruthy()
  expect(mcp('newsletter_cite', { observation: u.observation }).important).toBe(false)
  expect(
    mcp('newsletter_mark', {
      requestId: randomUUID(),
      observation: u.observation,
      base: u.watchVersion,
      important: true,
    }).important
  ).toBe(true)
  expect(
    mcp('newsletter_mark', {
      requestId: randomUUID(),
      observation: u.observation,
      base: u.watchVersion + 1,
      important: false,
    }).important
  ).toBe(false)
  const first = mcp('read', { document: e.document })
  expect(first.passages[0].text).toContain('https://publisher.org/post/0')
  const result = mcp('idea', {
    requestId: randomUUID(),
    title: 'Pinned via MCP ' + info.project.name,
    note: 'Context',
    pins: [{ document: e.document, version: 1, anchor: first.passages[0].anchor }],
  })
  expect(result.id).toBeTruthy()
  // Isolated browser contract only. An inert JPEG sample and a failed preview, no network to publishers.
  const sample = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 140
    canvas.height = 100
    return canvas.toDataURL('image/jpeg')
  })
  let leadId = '',
    failed = false
  await page.route('**/api/news/browse', async (route) => {
    const response = await route.fetch()
    const json = await response.json()
    if (json.items.length > 1) {
      leadId = json.items[0][0].id
      json.items[0][0].credit = 'Fixture credit'
      json.items[1][0].credit = 'Unavailable'
    }
    await route.fulfill({ response, json })
  })
  await page.route('**/api/news/thumbnail', async (route) => {
    const lead = route.request().postDataJSON().id === leadId
    if (!lead) failed = true
    await route.fulfill({ json: { image: lead ? sample : null } })
  })
  await page.goto('/#/newsletters?tab=edition&id=' + issue.id)
  await page.reload()
  await expect(page.locator('.newsPicture img')).toBeVisible()
  await expect(page.locator('.newsPicture figcaption')).toHaveText('Fixture credit')
  await expect(rows.first().getByRole('link', { name: /opens original/ })).toHaveAttribute(
    'target',
    '_blank'
  )
  await screen('thumbnail')
  await rows.nth(1).scrollIntoViewIfNeeded()
  await expect.poll(() => failed).toBeTruthy()
  await expect(rows.nth(1).locator('figure')).toHaveCount(0)
  await page.unroute('**/api/news/browse')
  await page.unroute('**/api/news/thumbnail')
  await api('assistant/revoke', { id: grant.id }, 201)
})
