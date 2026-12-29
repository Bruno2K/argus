import { test, expect, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
const click = (p: Page, name: string) => p.getByRole('button', { name, exact: true }).click()
async function login(p: Page) {
  p.setDefaultTimeout(6500)
  p.on('pageerror', (err) => console.log('Client error', err.message.slice(0, 150)))
  await p.goto('/')
  await p.getByLabel('Username').fill('bruno')
  await p.locator('#password').fill(process.env.SAMPLE_PASSWORD!)
  await click(p, 'Sign in')
  await expect(p.locator('.hero')).toBeVisible()
}
async function projects(p: Page) {
  if (p.viewportSize()!.width < 981) await click(p, 'Open menu')
  await p.getByRole('link', { name: 'Projects', exact: true }).first().click()
  await expect(p.locator('.plan h1')).toBeVisible()
}
async function api(p: Page, op: string, b?: any) {
  const res = await p.request.fetch('/api/' + op, {
    method: b ? 'POST' : 'GET',
    headers: { origin: 'http://127.0.0.1:18128', 'content-type': 'application/json' },
    data: b,
  })
  expect(res.ok(), op + ' ' + res.status()).toBeTruthy()
  return res.json()
}
const shot = async (p: Page, name: string) => {
  await p.evaluate(() => document.fonts.ready)
  expect(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy()
  if (process.env.SHOTS)
    await p.screenshot({
      path: process.env.SHOTS + '/' + test.info().project.name + '-m3-' + name + '.png',
      animations: 'disabled',
    })
}
function controls(p: Page) {
  const modal = p.getByRole('dialog')
  const button = (name: string) => modal.getByRole('button', { name, exact: true }).click()
  const fill = (label: string, text: string) => modal.getByLabel(label, { exact: true }).fill(text)
  const pick = (label: string, v: string) => modal.getByLabel(label, { exact: true }).selectOption(v)
  return { modal, button, fill, pick }
}
test('L5–6 turns two source passages into a reviewed software project, rejects and resubmits the same draft', async ({
  page: p,
}, info) => {
  test.setTimeout(60000)
  await login(p)
  const { modal, button, fill, pick } = controls(p)
  const title = 'Argus Studio · ' + info.project.name
  const docs = []
  for (const [name, plain] of [
    ['Design decisions', 'Review the deployment boundaries.'],
    ['QA evidence', 'Require a passing smoke test.'],
  ]) {
    docs.push(
      (
        await api(p, 'library/create', {
          kind: 'Page',
          plain,
          title: name + ' ' + info.project.name,
          tags: [],
        })
      ).id
    )
  }
  await projects(p)
  const tab = (s: string) => p.locator('.ptabs').first().getByText(s, { exact: true }).click()
  await tab('Ideas')
  await click(p, 'Capture idea')
  await fill('Idea title', 'Release checks · ' + info.project.name)
  for (const doc of docs) {
    await pick('Source document', doc)
    await expect(modal.locator('select').last().locator('option')).toHaveCount(2)
    await modal.locator('select').last().selectOption({ index: 1 })
    await button('Pin passage')
  }
  await expect(modal.locator('.cite')).toHaveCount(2)
  await button('Save idea')
  await expect(modal).toHaveCount(0)
  await p.locator('.deck section').first().getByText('Start a plan', { exact: false }).click()
  for (const [k, v] of Object.entries({
    Title: title,
    Goal: 'Publish a private release',
    Scope: 'Review and validation',
    Exclusions: 'External deployment',
    Requirements: 'Local test report',
    Risks: 'A stale proposal',
    Alternatives: 'Keep the baseline',
    Dependencies: 'Synthetic proof',
    'Success measures': 'Pass the pilot',
  }))
    await fill(k, v)
  await button('Save plan revision')
  await expect(modal).toHaveCount(0)
  await p.getByRole('button', { name: 'Revise', exact: true }).first().click()
  await fill('Goal', 'Ship a verified local candidate')
  await button('Save plan revision')
  await expect(modal).toHaveCount(0)
  await p.getByText('Read & compare').first().click()
  await expect(modal.locator('del')).toContainText('Publish a private release')
  await expect(modal.locator('.cite')).toHaveCount(2)
  await button('Close')
  await p.getByText('Propose roadmap').first().click()
  await pick('Domain', 'Software')
  await fill('Reason for change', 'First pilot')
  await modal.getByText('sprints · 0', { exact: true }).click()
  await button('Add sprint')
  await fill('Name', 'First iteration')
  await fill('Sprint goal', 'Verify a release')
  await fill('Sprint specification', 'A working application')
  await fill('Requirements', 'Validate local startup')
  await button('Apply to draft')
  await modal.getByText('items · 0', { exact: true }).click()
  await button('Add item')
  await fill('Name', 'Run smoke test')
  await fill('Specification', 'Test sign-in')
  await fill('Acceptance criteria', 'Private session persists')
  await modal.locator('select').first().selectOption({ label: 'First iteration' })
  await button('Apply to draft')
  await button('Submit for review')
  await expect(modal.getByText('Review proposal', { exact: true })).toBeVisible()
  await fill('Decision reason', 'Revise delivery notes')
  await button('Reject')
  await expect(modal.getByText('Rejected', { exact: true })).toBeVisible()
  expect((await api(p, 'planning')).projects.some((x: any) => x.name === title)).toBe(false)
  await button('Revise draft')
  await fill('Reason for change', 'Pilot with complete deployment exclusions')
  await button('Submit for review')
  await expect(modal.getByText(/Draft v2/)).toBeVisible()
  await fill('Decision reason', 'Local tests agreed')
  await shot(p, 'approval')
  await button('Approve roadmap')
  await expect(p.locator('.plan h1')).toHaveText(title)
  await expect(p.locator('.stats .stat').first().locator('strong')).toHaveText('1')
  await p.locator('.dashGrid .link').filter({ hasText: title }).click()
  const href = await modal.locator('.cite').first().getAttribute('href')
  expect(href).toContain('rev=1&anchor=')
  await modal.locator('.cite').first().click()
  await expect(p.locator('.found')).toHaveText('Review the deployment boundaries.')
  await p.getByRole('link', { name: 'Capture idea', exact: true }).click()
  await fill('Idea title', 'Check the boundary')
  await expect(modal.getByLabel('Source document')).toHaveValue(docs[0])
  await button('Pin passage')
  await expect(modal.locator('.cite')).toHaveAttribute('href', href!)
  await button('Save idea')
  await expect(modal).toHaveCount(0)
})
async function fixture(p: Page, domain: string, n: number) {
  const name =
    (domain === 'Reading' ? 'X-Men reading order' : 'Argus Librarian') + ' · ' + test.info().project.name
  const m = { id: randomUUID(), name: 'Owner review', date: '2027-01-28' }
  const sp = {
    id: randomUUID(),
    name: domain === 'Reading' ? 'Reading the annuals' : 'Library foundations',
    goal: 'Complete the pilot',
    spec: 'Verified baseline',
    requirements: ['Review evidence', 'Local use'],
    start: '2027-01-02',
    end: '2027-01-21',
    milestone: m.id,
  }
  const titles =
    domain === 'Software'
      ? [
          'Build the project index',
          'Check private sessions',
          'Publish a test report',
          'Review export fidelity',
          'Trace source references',
        ]
      : ['List the annuals', 'Verify issue order', 'Read the prologue', 'Check collected editions']
  const scope = {
    milestones: [m],
    plans: [],
    sprints: [sp],
    items: Array.from({ length: n }, (_, i) => ({
      id: randomUUID(),
      name: titles[i] || 'Review chapter ' + (i + 1),
      sprint: i === n - 1 ? '' : sp.id,
      spec: 'Review the source and record a result.',
      criteria: ['Check linked references'],
      tasks: ['Collect', 'Check', 'Record'],
      labels: i < 4 ? ['pilot'] : ['catalog'],
      dependencies: [],
      due: i % 2 ? '' : '2027-01-' + String(10 + (i % 16)).padStart(2, '0'),
    })),
  }
  const proposal = await api(p, 'planning/propose', {
    scope,
    blueprint: {
      name,
      domain,
      summary: 'Verify linked records against an approved scope.',
      docs: [],
      links: [],
    },
    reason: 'Initial scope',
  })
  const pub = await api(p, 'planning/approve', { proposal: proposal.id, reason: 'Baseline reviewed' })
  return { name, scope, sp, pub }
}
const assertParity = async (p: Page, level: string, params: string) => {
  const result = await api(p, 'planning/views?level=' + level + params)
  const wanted = result.map((x: any) => x.id).sort()
  expect(wanted.length).toBeGreaterThan(0)
  for (const view of ['Table', 'Kanban', 'Calendar']) {
    await click(p, view)
    const selector = view === 'Table' ? '.pgrid' : view === 'Kanban' ? '.board' : '.agenda'
    await expect(p.locator(selector)).toBeVisible()
    const ids = await p
      .locator(selector + ' [data-record]')
      .evaluateAll((nodes) => nodes.map((n) => n.getAttribute('data-record')).sort())
    expect(ids).toEqual(wanted)
    if (level === 'Items' && view === 'Calendar')
      await expect(p.locator('.agenda h3').filter({ hasText: 'Undated' })).toBeVisible()
  }
}
test('T04 synchronized planning pilot across software and reading, blocked work, stale moves, dates and export', async ({
  page: p,
}, info) => {
  test.setTimeout(90000)
  await login(p)
  const { button, fill, modal } = controls(p)
  const cases = [await fixture(p, 'Software', 34), await fixture(p, 'Reading', 5)]
  await projects(p)
  await p.getByLabel('Search records').fill(info.project.name)
  await p.getByLabel('Search records').press('Enter')
  await expect(p.locator('.pgrid [data-record]').first()).toBeVisible()
  await assertParity(p, 'Projects', '&q=' + info.project.name)
  for (const { pub, scope, sp, name } of cases) {
    const software = scope.items.length > 10
    const project = pub.project
    const item = scope.items[0]
    const base = { project, road: pub.id, item: item.id, action: 'Status' }
    const nav = async (level = '') => {
      await p.goto('/#/projects?project=' + project + '&level=' + level)
      await expect(p.locator('.plan h1')).toHaveText(name)
    }
    const counts = async (total: number, done: number, blocked: number) => {
      await nav()
      await expect(p.locator('.stat strong')).toHaveText([
        String(total),
        String(done),
        String(blocked),
        '0',
      ])
      await p.getByLabel('Dashboard scope').selectOption(sp.id)
      await expect(p.locator('.stat strong').first()).toHaveText(String(total - 1))
    }
    await counts(scope.items.length, 0, 0)
    await nav('Milestones')
    await expect(p.locator('.ptabs a')).toHaveText(['Overview', 'Roadmaps', 'Milestones', 'Sprints', 'Items'])
    await p.locator('.milestoneSummary').filter({ hasText: 'Owner review' }).click()
    const sprintLink = p.locator('.milestoneSprints a').filter({ hasText: sp.name })
    await expect(sprintLink).toHaveAttribute('href', new RegExp('sprint=' + sp.id))
    await expect(p.getByRole('button', { name: 'Propose edit', exact: true })).toBeVisible()
    await expect(p.locator('.milestoneTrack .ratio')).toHaveText('0/' + (scope.items.length - 1))
    for (const level of ['Roadmaps', 'Sprints', 'Items']) {
      await nav(level)
      let params = '&project=' + project
      if (level === 'Items') {
        await p.getByLabel('Label filter').selectOption('pilot')
        params += '&label=pilot'
        await expect(p.locator('.pgrid [data-record]')).toHaveCount(4)
      }
      await assertParity(p, level, params)
    }
    if (software) {
      await shot(p, 'calendar')
      await nav('Items')
      await click(p, 'Columns')
      await p.getByLabel('Labels', { exact: true }).click()
      await expect(p.getByLabel('Labels', { exact: true })).toBeChecked()
      await click(p, 'Columns')
      await p.getByRole('button', { name: 'Dates', exact: true }).click()
      await click(p, 'Next')
      await expect(p.locator('.pager')).toContainText('11–20')
      const selection = p.locator('.pgrid tr[data-record]').first()
      const selectedId = await selection.getAttribute('data-record')
      await selection.locator('button').click()
      await button('Close')
      await expect(modal).toHaveCount(0)
      await expect(p.locator('.pgrid .selected')).toHaveAttribute('data-record', selectedId!)
      await expect(p.locator('.pager')).toContainText('11–20')
      await expect(modal).toHaveCount(0)
      await shot(p, 'table')
    }
    await nav('Items')
    await p.getByLabel('Label filter').selectOption('pilot')
    await click(p, 'Kanban')
    const card = p.locator('[data-record="' + item.id + '"]')
    const flow = software
      ? ['Backlog', 'Ready', 'In Progress', 'Code Review', 'QA', 'UAT', 'Done']
      : ['Planned', 'In Progress', 'Review', 'Done']
    const at = async (i: number) =>
      expect(p.locator('[data-lane="' + flow[i] + '"] [data-record="' + item.id + '"]')).toHaveCount(1)
    await at(0)
    if (software && info.project.name === 'desktop') {
      await card.dragTo(p.locator('[data-lane="In Progress"]'), {
        sourcePosition: { x: 22, y: 18 },
        targetPosition: { x: 25, y: 60 },
      })
      await expect(p.locator('.problem')).toContainText('one stage')
      await at(0)
    }
    await card.locator('.nameBtn').focus()
    await p.keyboard.press('ArrowRight')
    await at(1)
    await api(p, 'planning/activity', { ...base, seq: 1, status: flow[0] })
    await card.locator('.nameBtn').press('ArrowRight')
    await expect(p.locator('.problem')).toContainText('another session')
    await at(0)
    await card.evaluate((n) =>
      n.scrollIntoView({ block: 'center', inline: 'start', behavior: 'instant' })
    )
    if (info.project.name === 'desktop')
      await card.dragTo(p.locator('[data-lane="' + flow[1] + '"]'), {
        sourcePosition: { x: 22, y: 18 },
        targetPosition: { x: 25, y: 60 },
      })
    else await card.getByRole('button', { name: 'Advance ' + item.name }).tap()
    await at(1)
    if (software) await shot(p, 'board')
    await card.locator('.nameBtn').click()
    await modal.getByLabel('Activity type').selectOption('Block')
    await fill('Activity note or acceptance evidence', 'Awaiting source review')
    await button('Record activity')
    await expect(modal.locator('.problem')).toContainText('Awaiting')
    await button('Close')
    await counts(scope.items.length, 0, 1)
    await p.locator('.stat').filter({ hasText: 'Blocked' }).click()
    await expect(p.locator('.pgrid [data-record]')).toHaveCount(1)
    await p.locator('.pgrid .nameBtn').click()
    await modal.getByLabel('Activity type').selectOption('Unblock')
    await fill('Activity note or acceptance evidence', 'Owner responded')
    await button('Record activity')
    await expect(modal.getByText(/outside the selected filters/)).toBeVisible()
    await button('Close')
    await counts(scope.items.length, 0, 0)
    await nav('Items')
    await p.locator('.pgrid .nameBtn').filter({ hasText: item.name }).click()
    for (const stage of flow.slice(2)) {
      if (stage === 'Done') {
        await fill('Activity note or acceptance evidence', 'Owner checked each criterion')
        await modal.getByRole('checkbox').check()
      }
      await button('Move to ' + stage)
      await expect(modal.locator('.pill').first()).toHaveText(stage)
    }
    await button('Close')
    await counts(scope.items.length, 1, 0)
    if (software) await shot(p, 'dashboard')
    const download = p.waitForEvent('download')
    await p.getByRole('link', { name: 'Export', exact: true }).click()
    const exportJson = JSON.parse(await readFile(await (await download).path(), 'utf8'))
    expect(exportJson.roadmap.version).toBe(1)
    expect(exportJson.roadmap.scope.items[0].id).toBe(item.id)
    await nav('Items')
    await click(p, 'Calendar')
    await p.locator('[data-record="' + item.id + '"]').click()
    await modal.getByText(/Propose sprint/).click()
    await fill('Committed due date', '2027-01-21')
    await modal.getByLabel('Sprint', { exact: true }).selectOption('')
    await button('Apply to draft')
    await fill('Reason for change', 'Move to backlog and adjust due date')
    await button('Submit for review')
    await expect(modal.locator('ins').first()).toContainText('Backlog')
    expect((await api(p, 'planning')).roadmaps.filter((x: any) => x.project === project)).toHaveLength(1)
    await fill('Decision reason', 'Change accepted')
    await button('Approve roadmap')
    await expect(p.locator('.stat strong')).toHaveText([String(scope.items.length), '1', '0', '0'])
    await p.getByLabel('Dashboard scope').selectOption(sp.id)
    await expect(p.locator('.stat strong')).toHaveText([String(scope.items.length - 2), '0', '0', '0'])
    const state = await api(p, 'planning')
    const versions = state.roadmaps.filter((x: any) => x.project === project)
    expect(versions).toHaveLength(2)
    expect(versions[0].scope.items[0].specId).toBe(versions[1].scope.items[0].specId)
    await nav('Roadmaps')
    await p.locator('.nameBtn').filter({ hasText: 'v2' }).click()
    await expect(modal.locator('ins')).toContainText('Backlog')
    await button('Close')
  }
})

test('Certification starts empty, opens a proposal from a pinned revision and rejects without changing scope', async ({
  page: p,
}, info) => {
  await login(p)
  const { modal, button, fill, pick } = controls(p)
  const name = 'Certification · ' + info.project.name
  await projects(p)
  await click(p, 'New project')
  await fill('Project name', name)
  await pick('Domain', 'Certification')
  await expect(modal.getByText('Repository', { exact: true })).toHaveCount(0)
  await button('Create empty project')
  await expect(p.locator('.plan h1')).toHaveText(name)
  const project = await p.evaluate(() => new URLSearchParams(location.hash.split('?')[1]).get('project'))
  await expect(p.getByText('No approved items')).toBeVisible()
  const idea = await api(p, 'planning/idea', { title: 'Reading sources', pins: [], note: 'Standalone' })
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
    ].map((k) => [k, 'Study ' + k + ' ' + info.project.name])
  )
  await api(p, 'planning/plan', { ideas: [idea.id], fields })
  await p.goto('/#/projects?tab=Plans')
  await p.reload()
  await p
    .locator('.deck section')
    .filter({ hasText: fields.Title })
    .getByRole('button', { name: 'Propose roadmap' })
    .click()
  await pick('Target project', project!)
  await fill('Reason for change', 'Evaluate the study outline')
  await button('Submit for review')
  await expect(modal.locator('ins')).toHaveText(fields.Title + ' · v1')
  await fill('Decision reason', 'Needs a reading checklist')
  await button('Reject')
  await expect(modal.getByText('Rejected', { exact: true })).toBeVisible()
  await button('Close')
  await p.goto('/#/projects?project=' + project)
  await expect(p.getByText('No approved items')).toBeVisible()
  await expect(p.locator('.dashGrid').getByText('Rejected', { exact: true })).toBeVisible()
  await p.goto('/#/projects?project=' + randomUUID())
  await expect(p.getByText('Access denied or record unavailable')).toBeVisible()
})

test('M3 release gate compares v1 and v2 then moves one of 132 items across all views without a v3', async ({
  page: p,
}) => {
  test.setTimeout(50000)
  await login(p)
  const { modal, button } = controls(p)
  const { pub, scope } = await fixture(p, 'Software', 132)
  const project = pub.project
  const x = scope.items[0]
  x.criteria.push('Compare the effective index')
  const draft = await api(p, 'planning/propose', {
    scope,
    project,
    base: pub.id,
    reason: 'Clarify the release criteria',
  })
  const v2 = await api(p, 'planning/approve', { proposal: draft.id, reason: 'Criteria reviewed' })
  const before = await api(p, 'planning/export/' + v2.id)
  await projects(p)
  await p.goto('/#/projects?project=' + project + '&level=Roadmaps')
  await p.locator('.nameBtn').filter({ hasText: 'v2' }).click()
  await expect(modal.locator('del')).not.toContainText('effective index')
  await expect(modal.locator('ins')).toContainText('Compare the effective index')
  await button('Open items')
  await expect(p.locator('.pager')).toContainText('1–10 of 132')
  await click(p, 'Next')
  await expect(p.locator('.pager')).toContainText('11–20')
  await p.getByLabel('Label filter').selectOption('pilot')
  await expect(p.locator('.pgrid [data-record]')).toHaveCount(4)
  await click(p, 'Kanban')
  const card = '[data-record="' + x.id + '"]'
  await p.locator('.board ' + card + ' .nameBtn').press('ArrowRight')
  await expect(p.locator('[data-lane="Ready"] ' + card)).toHaveCount(1)
  await click(p, 'Calendar')
  await expect(p.locator('.agenda ' + card)).toContainText('Ready')
  await p.reload()
  await expect(p.getByLabel('Label filter')).toHaveValue('pilot')
  await click(p, 'Table')
  await expect(p.locator('.pgrid ' + card)).toContainText('Ready')
  await p.locator('.pgrid ' + card + ' .nameBtn').click()
  const record = async (action: string, note: string) => {
    await modal.getByLabel('Activity type').selectOption(action)
    await modal.getByLabel('Activity note or acceptance evidence').fill(note)
    await button('Record activity')
  }
  await record('Evidence', 'Trial run logged')
  await expect(modal.getByText(/Evidence · Trial run logged/)).toBeVisible()
  await record('Block', 'Need another reading')
  await expect(modal.locator('.problem')).toContainText('Need another reading')
  await button('Close')
  await expect(modal).toHaveCount(0)
  await p.goto('/#/projects?project=' + project)
  await expect(p.locator('.stat strong')).toHaveText(['132', '0', '1', '0'])
  await p.locator('.stat').filter({ hasText: 'Blocked' }).click()
  await p.locator('.pgrid ' + card + ' .nameBtn').click()
  await expect(modal.getByText(/Evidence · Trial run logged/)).toBeVisible()
  await button('Close')
  await click(p, 'Kanban')
  await p.locator('.board ' + card + ' .nameBtn').click()
  await record('Unblock', 'Second reading complete')
  await expect(modal.getByText(/outside the selected filters/)).toBeVisible()
  await button('Close')
  await p.getByRole('button', { name: 'Clear', exact: true }).click()
  await click(p, 'Calendar')
  await expect(p.locator('.agenda ' + card)).toContainText('Ready')
  await expect(p.locator('.agenda ' + card)).not.toContainText('Blocked')
  const versions = (await api(p, 'planning')).roadmaps.filter((a: any) => a.project === project)
  expect(versions.map((r: any) => r.id)).toEqual([v2.id, pub.id])
  expect(await api(p, 'planning/export/' + v2.id)).toEqual(before)
  await p.goto('/#/projects?project=' + project)
  await expect(p.locator('.stat strong')).toHaveText(['132', '0', '0', '0'])
  await p.locator('.stat').filter({ hasText: 'Accepted' }).click()
  await expect(p.getByText('No matching records')).toBeVisible()
})
