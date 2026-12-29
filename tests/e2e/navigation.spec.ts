import { test, expect } from '@playwright/test'
test('keyboard pagination, retry autosave, reconnect a note, block export after access ends', async ({
  page: p,
}, info) => {
  const click = (name: string) => p.getByRole('button', { name, exact: true }).click()
  await p.goto('/')
  await p.getByLabel('Username').fill('bruno')
  await p.locator('#password').fill(process.env.SAMPLE_PASSWORD!)
  await click('Sign in')
  await expect(p.locator('.hero')).toBeVisible()
  const tag = 'shelf-' + info.project.name + '-' + Date.now()
  const target = await p.evaluate(async (tag) => {
    let id = ''
    for (let i = 1; i <= 14; i++) {
      const res = await fetch('/api/library/create', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          title: 'Issue ' + i,
          kind: 'Note',
          plain: 'Annual reading notes',
          tags: [tag],
        }),
      })
      if (!res.ok) throw Error('Cannot create fixture')
      id = (await res.json()).id
    }
    return id
  }, tag)
  await p.goto('/#/documents?folder=invalid')
  await p.getByText('Return to Documents').click()
  await p.getByLabel('Tag', { exact: true }).selectOption(tag)
  await click('Apply')
  await expect(p.locator('.entries>a')).toHaveCount(12)
  await click('Next')
  await expect(p.locator('.entries>a')).toHaveCount(2)
  const row = p.locator('.entries>a').last()
  await row.focus()
  await p.keyboard.press('Enter')
  await expect(p.locator('article h1')).toHaveText('Issue 1')
  await p.goBack()
  await expect(row).toBeFocused()
  await expect(p.getByLabel('Tag', { exact: true })).toHaveValue(tag)
  await row.click()
  await click('Add link')
  await p.locator('.modal select').first().selectOption('Cites')
  await p.locator('.modal select').nth(1).selectOption(target)
  await click('Save link')
  await expect(p.locator('.filing')).toContainText('Cites · v1')
  await click('Edit')
  await p.route('**/api/library/save', (route) => route.fulfill({ status: 503, body: '{}' }), {
    times: 1,
  })
  await p.locator('.writing p').first().click()
  await p.keyboard.press('End')
  await p.keyboard.type(' Pending revision')
  await expect(p.locator('.controls')).toContainText('Saving')
  await expect(p.locator('.controls')).toContainText('Save failed')
  await click('Retry')
  await expect(p.locator('.controls')).toContainText('Draft saved')
  await click('Save & close')
  await expect(p.locator('.paper')).not.toContainText('Pending revision')
  await p.reload()
  await click('Resume draft')
  await expect(p.locator('.writing')).toContainText('Pending revision')
  await click('Propose')
  await click('Submit proposal')
  await click('Review proposal')
  await click('Reject proposal')
  await expect(p.locator('.notice')).toHaveCount(0)
  await expect(p.locator('article .eyebrow')).toContainText('v1')
  await click('Export')
  const downloads: string[] = []
  p.on('download', (f) => downloads.push(f.suggestedFilename()))
  await p.evaluate(async () => {
    await fetch('/api/logout', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    })
  })
  await click('Markdown')
  await expect(p.getByRole('alert')).toContainText('session ended')
  expect(downloads).toHaveLength(0)
})
