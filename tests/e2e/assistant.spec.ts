import { test, expect } from '@playwright/test'
test('Manual conversation, review and access across both themes', async ({ page, baseURL }, info) => {
  test.setTimeout(75000)
  test.skip(baseURL !== 'http://127.0.0.1:18238', 'Requires isolated M4 fixture')
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
  const label = (name: string) => page.getByLabel(name, { exact: true })
  const view = page.locator('.assistant')
  async function check(stage: string) {
    for (const theme of ['light', 'dark']) {
      if (
        (await page.locator('html').evaluate((el) => el.classList.contains('dark'))) !==
        (theme === 'dark')
      )
        await click(theme === 'dark' ? 'Dark theme' : 'Light theme')
      await page.evaluate(() => document.fonts.ready)
      expect(
        await page.evaluate(() => {
          const issues: string[] = []
          if (document.documentElement.scrollWidth > innerWidth) issues.push('page')
          for (const el of document.querySelectorAll<HTMLElement>(
            '.assistant .panel,.assistant .aPick[aria-pressed=true],.assistant .ptabs [aria-current],.navitem[aria-current],.assistant .aChoice'
          )) {
            if (!el.offsetWidth) continue
            const s = getComputedStyle(el)
            if (el.scrollWidth > el.clientWidth + 1) issues.push('overflow ' + el.className)
            if (new Set([s.borderTop, s.borderRight, s.borderLeft, s.borderBottom]).size > 1)
              issues.push('stripe ' + el.className)
          }
          return issues
        }),
        stage + ' ' + theme
      ).toEqual([])
      if (process.env.SHOTS)
        await page.screenshot({
          path: process.env.SHOTS + '/' + info.project.name + '-' + stage + '-' + theme + '.png',
          fullPage: true,
        })
    }
  }
  await page.goto('/')
  await page.getByLabel('Username').fill('bruno')
  await page.locator('#password').fill(process.env.SAMPLE_PASSWORD!)
  await click('Sign in')
  await expect(page.locator('.hero')).toBeVisible()
  page.setDefaultTimeout(7000)
  if (await page.getByRole('button', { name: 'Open menu' }).isVisible()) await click('Open menu')
  await page.getByRole('link', { name: 'Assistant', exact: true }).click()
  await expect(view).toContainText('No model configured')
  await label('Search the library').fill('Win')
  await view.getByRole('button', { name: 'Search', exact: true }).click()
  await page.locator('details .aPick').filter({ hasText: 'Wind' }).first().click()
  await view.locator('.aPick span').filter({ hasText: 'Turbine' }).first().click()
  const citation = view.locator('.cite a').first()
  await expect(citation).toHaveAttribute('href', /doc=.+rev=.+anchor=/)
  const [source] = await Promise.all([page.waitForEvent('popup'), citation.click()])
  await expect(source.locator('main')).toContainText('Turbine evidence')
  await source.close()
  const title = 'Fixture evaluation ' + info.project.name
  await label('Title').fill(title)
  await label('Idea').fill('Pilot ' + info.project.name + ' wind measurements.')
  await label('Rationale').fill('Compare actual evidence.')
  await click('Preview change')
  await expect(view.locator('ins:visible')).toContainText('Pilot')
  await check('preview')
  await click('Send for review')
  await expect(view.getByRole('heading', { name: 'Review changes' })).toBeVisible()
  await view.locator('.aPick:visible').filter({ hasText: title }).first().click()
  await check('review')
  await click('Reject')
  await click('History')
  await view.locator('.aPick:visible').filter({ hasText: title }).first().click()
  await click('Retry for review')
  await click('Approve idea')
  await expect(view).toContainText('Published after review.')
  await page.getByRole('link', { name: 'Access', exact: true }).click()
  await label('Client name').fill('Local ' + info.project.name)
  await label('Filter').fill('Wind')
  await view.getByRole('checkbox', { name: /Wind/ }).check()
  await check('access')
  await click('Issue credential')
  await expect(label('Client secret')).toHaveAttribute('type', 'password')
  await click('Dismiss secret')
  await view
    .locator('.line')
    .filter({ hasText: 'Local ' + info.project.name })
    .getByRole('button', { name: 'Revoke' })
    .click()
  await expect(view).toContainText('Access revoked.')
  const client = 'Operator ' + info.project.name
  await label('Client name').fill(client)
  await view.getByRole('combobox', { name: 'Access scope', exact: true }).selectOption('workspace')
  await view
    .getByRole('combobox', { name: 'Role', exact: true })
    .selectOption({ label: 'Workspace operator' })
  await expect(view).toContainText('Entire workspace')
  await expect(view.getByRole('checkbox', { name: 'Request recoverable archive' })).not.toBeChecked()
  await view.getByText('Customize permissions').click()
  const commit = view.getByRole('checkbox', { name: 'Commit document revisions without review' })
  await expect(commit).toBeChecked()
  await commit.uncheck()
  await expect(commit).not.toBeChecked()
  await expect(label('Create documents, edit metadata and save drafts')).toBeChecked()
  await commit.check()
  await check('workspace')
  await click('Issue credential')
  await expect(label('Client secret')).toHaveAttribute('type', 'password')
  await click('Dismiss secret')
  const item = view
    .locator('.line')
    .filter({ hasText: client })
    .filter({ hasText: 'Permissions and scope' })
    .first()
  await item.locator('summary').click()
  await item.getByRole('button', { name: 'Rotate credential' }).click()
  await expect(label('Client secret')).toHaveAttribute('type', 'password')
  await click('Dismiss secret')
  await item.getByRole('button', { name: 'Revoke' }).click()
  await expect(item).toContainText('Revoked')
  await view.getByRole('link', { name: /^Review/ }).click()
  const archive = view.locator('article').filter({ hasText: 'Recover ' + info.project.name })
  await archive.getByRole('button', { name: 'Review archive' }).click()
  await archive.getByRole('button', { name: 'Confirm archive' }).click()
  await archive.getByRole('button', { name: 'Restore from archive' }).click()
  await expect(archive).toContainText('restored')
})
