import { test, expect, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'
const pw = process.env.SAMPLE_PASSWORD
if (!pw) throw Error('Pass SAMPLE_PASSWORD for the disposable local owner.')
const capture = async (page: Page, name: string) => {
  if (process.env.SHOTS) {
    mkdirSync(process.env.SHOTS, { recursive: true })
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({
      animations: 'disabled',
      path: process.env.SHOTS + '/' + test.info().project.name + '-' + name + '.png',
      fullPage: true,
    })
  }
  const widths = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth])
  expect(widths[0]).toBeLessThanOrEqual(widths[1])
}
async function login(page: Page) {
  await page.goto('/')
  await expect(page.getByLabel('Username')).toBeVisible()
  await capture(page, 'login')
  await page.getByLabel('Username').fill('bruno')
  await page.locator('#password').fill(pw!)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page.getByRole('searchbox', { name: 'Search documents' })).toBeVisible()
}
async function jump(page: Page, query: string) {
  await page.keyboard.press('Control+k')
  await page.getByRole('textbox', { name: 'Find a page' }).fill(query)
  await page.keyboard.press('Enter')
}
test('private shell shows the library without design previews', async ({ page }) => {
  const remote: string[] = []
  page.on('request', (req) => {
    if (req.url().startsWith('http') && new URL(req.url()).hostname !== '127.0.0.1')
      remote.push(req.url())
  })
  await login(page)
  await expect(page.getByRole('heading', { name: 'Design previews' })).toHaveCount(0)
  await expect(page.getByRole('navigation', { name: 'Workspace' }).getByText('Previews')).toHaveCount(0)
  await capture(page, 'home')
  await page.goto('/#/roadmap-review')
  await expect(page.getByRole('searchbox', { name: 'Search documents' })).toBeVisible()
  await jump(page, 'documents')
  await expect(page.getByRole('heading', { name: 'Collections' })).toBeVisible()
  await capture(page, 'documents')
  expect(remote).toEqual([])
})

test('menu, keyboard, theme, empty state and sign-out', async ({ page }) => {
  await login(page)
  await page.getByRole('button', { name: 'Dark theme' }).click()
  await capture(page, 'dark')
  await page.reload()
  await expect(page.getByRole('button', { name: 'Light theme' })).toBeVisible()
  if (page.viewportSize()!.width < 981) {
    await page.getByRole('button', { name: 'Open menu' }).click()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
  }
  await jump(page, 'newsletters')
  await expect(page.getByText('No sources connected')).toBeVisible()
  await jump(page, 'Settings')
  await page.getByRole('button', { name: 'Sign out', exact: true }).click()
  await expect(page.getByLabel('Username')).toBeVisible()
  await page.reload()
  await expect(page.getByLabel('Username')).toBeVisible()
})
test('loading, denied and retry states', async ({ page }) => {
  await login(page)
  await page.route(
    '**/api/workspaces/*',
    async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 450))
      await route.fulfill({ status: 403, body: '{}' })
    },
    { times: 1 }
  )
  await page.reload()
  await expect(page.getByText('Opening your library…')).toBeVisible()
  await expect(page.getByText('Access denied')).toBeVisible()
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByRole('searchbox', { name: 'Search documents' })).toBeVisible()
  await page.route('**/api/session', (r) => r.fulfill({ status: 503, body: '{}' }), { times: 1 })
  await page.reload()
  await expect(page.getByText('Library unavailable')).toBeVisible()
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByRole('searchbox', { name: 'Search documents' })).toBeVisible()
})
