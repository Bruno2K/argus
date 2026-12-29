import { test, expect } from '@playwright/test'
import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { resolve } from 'node:path'

test('Ideas inbox and converted archive follow current native plan links', async ({
  page,
  baseURL,
}, info) => {
  test.skip(baseURL !== 'http://127.0.0.1:18238', 'Only disposable local fixture')
  test.setTimeout(90000)
  page.setDefaultTimeout(7000)
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const tab = (name: string) => page.getByRole('link', { name, exact: true }).first().click()
  const search = page.getByRole('searchbox', { name: 'Search ideas' })
  const api = async (op: string, data?: object) => {
    const res = await page.request.fetch('/api/' + op, {
      method: data ? 'POST' : 'GET',
      headers: { origin: baseURL! },
      data,
    })
    expect(res.ok(), op + ' ' + res.status()).toBeTruthy()
    return res.json()
  }
  const fields = (Title: string) => ({
    Title,
    Goal: 'Test',
    Scope: 'One',
    Exclusions: 'None',
    Requirements: 'User',
    Risks: 'None',
    Alternatives: 'Other',
    Dependencies: 'None',
    'Success measures': 'Visible',
  })
  await page.goto('/')
  await page.getByLabel('Username').fill('bruno')
  await page.locator('#password').fill(process.env.SAMPLE_PASSWORD!)
  await button('Sign in').click()
  await expect(page.locator('.hero')).toBeVisible()
  const fresh = !(await api('planning')).ideas.length
  if (fresh) {
    const { id } = await api('library/create', {
      kind: 'Page',
      title: 'Field journal',
      plain: 'An observation',
      tags: [],
    })
    const { rev } = await api('library/doc/' + id)
    for (let n = 1; n <= 10; n++)
      await api('planning/idea', {
        title: 'Métrica ' + n,
        note: 'Context ' + n,
        pins:
          n === 10 ? [{ document: id, version: rev.version, anchor: rev.body.content[0].attrs.id }] : [],
      })
  }
  if (await button('Open menu').isVisible()) await button('Open menu').click()
  await tab('Projects')
  await tab('Ideas')
  const cards = page.locator('.deck section')
  const modal = page.getByRole('dialog')
  if (fresh) {
    await expect(button('Inbox · 10')).toHaveAttribute('aria-pressed', 'true')
    await button('Converted · 0').click()
    await expect(page.getByText('No converted ideas yet')).toBeVisible()
    await button('Inbox · 10').click()
    await button('Next').click()
    await expect(cards).toHaveCount(2)
    await search.fill('metrica 10')
    await expect(cards).toHaveCount(1)
    await button('Start a plan →').click()
    for (const [k, v] of Object.entries(fields('Owner pilot')))
      await modal.getByLabel(k, { exact: true }).fill(v)
    await button('Save plan revision').click()
    await expect(modal).toHaveCount(0)
    await tab('Ideas')
    await expect(button('Inbox · 9')).toBeVisible()
    await expect(button('Converted · 1')).toBeVisible()
    const { ideas } = await api('planning')
    const grant = await api('assistant/issue', {
      label: 'Local idea test',
      permission: 'read',
      whole: true,
      capabilities: ['planning', 'plans'],
      documents: [],
      folders: [],
    })
    const mcp = spawnSync(
      process.execPath,
      [resolve(process.env.ARGUS_TEST_SOURCE || '.', 'scripts/argus-check.mjs'), '--call'],
      {
        env: { ...process.env, ARGUS_TEST_PORT: '18238', ARGUS_CLIENT_SECRET: grant.token },
        windowsHide: true,
        timeout: 15000,
        encoding: 'utf8',
        input:
          JSON.stringify({
            operation: 'plan',
            args: {
              requestId: randomUUID(),
              ideas: ideas.map((x: { id: string }) => x.id),
              fields: fields('Team study'),
            },
          }) + '\n',
      }
    )
    await api('assistant/revoke', { id: grant.id })
    expect(mcp.status).toBe(0)
    await expect(button('Inbox · 0')).toBeVisible({ timeout: 38000 })
  }
  async function layout(name: string) {
    for (const theme of ['light', 'dark']) {
      if (
        (await page.locator('html').evaluate((el) => el.classList.contains('dark'))) !==
        (theme === 'dark')
      )
        await button(theme === 'dark' ? 'Dark theme' : 'Light theme').click()
      await page.evaluate(() => document.fonts.ready)
      expect(
        await page.evaluate(
          () =>
            document.documentElement.scrollWidth <= innerWidth &&
            [...document.querySelectorAll('.switch,.deck section,.pfilters')].every(
              (el) => el.scrollWidth <= el.clientWidth + 1
            )
        )
      ).toBeTruthy()
      if (process.env.SHOTS)
        await page.screenshot({
          path: process.env.SHOTS + '/' + info.project.name + '-' + name + '-' + theme + '.png',
        })
    }
  }
  await expect(button('Inbox · 0')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByText('Every idea has a plan')).toBeVisible()
  await layout('inbox')
  await button('Converted · 10').click()
  await expect(cards).toHaveCount(8)
  await layout('converted')
  await button('Next').click()
  await expect(cards).toHaveCount(2)
  await search.fill('no match')
  await button('Clear search').click()
  await expect(cards).toHaveCount(8)
  for (const term of ['Owner pilot', 'Field journal', 'Context 10', 'metrica 10']) {
    await search.fill(term)
    await expect(cards).toHaveCount(1)
  }
  await expect(button('Team study')).toBeVisible()
  await button('Owner pilot').click()
  await expect(modal).toContainText('Context 10')
  await expect(modal.locator('.cite')).toHaveCount(1)
  await button('Close').click()
  await expect(search).toHaveValue('metrica 10')
  await tab('Plans')
  await expect(cards).toHaveCount(2)
  await cards.filter({ hasText: 'Owner pilot' }).getByText('Read & compare').click()
  await expect(modal).toContainText('Métrica 10')
  await expect(modal.locator('.cite')).toHaveCount(1)
  await button('Close').click()
  await tab('Ideas')
  await expect(button('Inbox · 0')).toHaveAttribute('aria-pressed', 'true')
})
