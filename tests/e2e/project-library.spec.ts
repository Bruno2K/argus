import { expect, test, type Page } from '@playwright/test'

async function checkLayout(page: Page, label: string) {
  await page.evaluate(() => document.fonts.ready)
  const problems = await page.evaluate(() => {
    const issues: string[] = []
    if (document.documentElement.scrollWidth > window.innerWidth) issues.push('page overflow')
    for (const el of document.querySelectorAll(
      '.navitem[aria-current], .stat, .projectHeading, .appointment, .ptabs [aria-current], .shelf-tabs [aria-current], .homeProject'
    )) {
      const s = getComputedStyle(el)
      if (el.getBoundingClientRect().width === 0) continue
      if (
        new Set([s.borderLeft, s.borderRight, s.borderTop, s.borderBottom]).size !== 1 ||
        (s.boxShadow.includes('inset') && !s.boxShadow.includes('0px 0px 0px '))
      )
        issues.push(el.className + ' asymmetric border or inset')
    }
    return issues
  })
  expect(problems, label).toEqual([])
  if (process.env.SHOTS)
    await page.screenshot({
      path: process.env.SHOTS + '/' + test.info().project.name + '-filing-' + label + '.png',
    })
}

test('Home, project brief and topic share a page across themes without side stripes', async ({
  page,
}, info) => {
  test.setTimeout(50000)
  const title = 'Research archive ' + info.project.name + ' ' + Date.now()
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
  const modal = page.getByRole('dialog')
  const submit = (name: string) => modal.getByRole('button', { name, exact: true }).click()
  const pick = (name: string) => modal.getByLabel('Project thread').selectOption({ label: name })
  await page.goto('/')
  await page.getByLabel('Username').fill('bruno')
  await page.locator('#password').fill(process.env.SAMPLE_PASSWORD!)
  await click('Sign in')
  await page.getByRole('link', { name: 'Collections' }).click()
  await page.locator('.shelf a').filter({ hasText: 'Projects' }).first().click()
  await expect(page.getByRole('button', { name: 'New topic' })).toHaveCount(0)
  await page.getByRole('link', { name: 'New project' }).click()
  await modal.getByLabel('Project name').fill(title)
  await modal.getByLabel('Domain', { exact: true }).selectOption('Research')
  await submit('Create empty project')
  await expect(page.locator('.projectHeading h1')).toHaveText(title)
  await checkLayout(page, 'overview')
  await page.getByText('Project folder · 0').click()
  await expect(page.locator('.shelf')).toHaveCount(4)
  await click('New page')
  await modal.getByLabel('Title').fill(title)
  await pick('History')
  await submit('Create')
  const filing = page.locator('.filing').filter({ hasText: title })
  await expect(filing).toContainText('History')
  const doc = new URLSearchParams(page.url().split('?')[1]).get('doc')!
  await filing.getByRole('link').click()
  await page.getByText('Open project →').click()
  await expect(page.getByText('Project folder · 1')).toBeVisible()
  await page.locator('.briefRow button').click()
  await pick('Evidence')
  await submit('Save placement')
  await expect(page.locator('.projectDocuments summary')).toContainText('Evidence')
  await page.locator('.briefRow button').click()
  await submit('Unlink from project')
  await expect(page.getByText('Project folder · 0')).toBeVisible()
  await click('Link document')
  await modal.getByLabel('Filter documents').fill(title)
  await modal.locator('select[name=id]').selectOption(doc)
  await pick('Roadmap')
  await submit('Link document')
  await expect(page.locator('.briefRow a')).toHaveAttribute('href', new RegExp(doc))
  await page.goto('/#/home')
  await expect(page.locator('.homeDoc').filter({ hasText: title })).toContainText(title)
  await expect(page.locator('.homeProject').filter({ hasText: title })).toContainText(title)
  await checkLayout(page, 'home')
  await click('Dark theme')
  await checkLayout(page, 'dark-home')
  await page.locator('.homeProject').filter({ hasText: title }).getByText('Documents').click()
  await expect(page.locator('.entries a').first()).toContainText(title)
  await checkLayout(page, 'folder')
  if (page.viewportSize()!.width < 981) {
    await click('Open menu')
    await expect(page.locator('.drawer .navitem[aria-current]')).toHaveText('Documents')
    await checkLayout(page, 'drawer')
    await page.keyboard.press('Escape')
  }
  await page.locator('.entries a').first().click()
  await expect(filing).toContainText('Roadmap')
  await click('Unlink from project')
  await submit('Confirm unlink')
  await expect(filing).toHaveCount(0)
  await page.locator('.lib .back').click()
  await click('Link document')
  await modal.getByLabel('Filter documents').fill(title)
  await modal.locator('select[name=id]').selectOption(doc)
  await pick('Specs & notes')
  await submit('Link document')
  await expect(modal).toHaveCount(0)
  await page.getByText('Open project →').click()
  await expect(page.locator('.projectDocuments summary')).toContainText('Specs & notes')
  await checkLayout(page, 'dark-overview')
  await page.getByRole('link', { name: 'Milestones', exact: true }).click()
  await checkLayout(page, 'milestones')
  await page.goto('/#/home')
  await page.getByRole('searchbox').fill(title)
  await click('Search library')
  await expect(page.locator('.entries a').first()).toContainText(title)
})
