import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
const click = (p: Page, name: string) => p.getByRole('button', { name, exact: true }).click()
const publish = async (p: Page, name: string) => {
  await click(p, 'Publish')
  await p.getByLabel('Version name').fill(name)
  await click(p, 'Confirm publication')
}
const shot = async (p: Page, id: string) => {
  if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/' + id + '.png' })
}
test('long X-Men guide, private import, saved draft and concurrent edits', async ({
  page: p,
  browser,
}, info) => {
  test.setTimeout(75000)
  p.setDefaultTimeout(6000)
  const device = info.project.name,
    title = 'X-Men reading guide · ' + device
  const posts: string[] = [],
    errors: string[] = []
  p.on('request', (r) => {
    if (!r.url().startsWith('http://127.0.0.1:18128/') && !r.url().startsWith('blob:'))
      posts.push(r.url())
  })
  p.on('pageerror', (e) => {
    errors.push(e.message)
    console.log(e.message.slice(0, 150))
  })
  await p.goto('/')
  await p.getByLabel('Username').fill('bruno')
  await p.locator('#password').fill(process.env.SAMPLE_PASSWORD!)
  await click(p, 'Sign in')
  await expect(p.locator('.hero')).toBeVisible()
  await p.goto('/#/documents')
  const action = async (op: string, data: object) =>
    p.evaluate(
      async ({ op, data }) => {
        const response = await fetch('/api/library/' + op, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(data),
        })
        if (!response.ok) throw Error(op + ' failed ' + response.status)
        return (await response.json()).id
      },
      { op, data }
    )
  const area = await action('add-node', { name: 'Comics · ' + device, kind: 'area' })
  const topic = await action('add-node', { name: 'X-Men', kind: 'topic', parent: area })
  const guideThread = await action('add-node', { name: 'Reading Guide', kind: 'thread', parent: topic })
  const list = await action('add-node', { name: 'Reading List', kind: 'thread', parent: topic })
  const index = await action('create', {
    title: 'Issue index · ' + device,
    kind: 'Page',
    plain: 'Browse the latest guide or follow the original citation.',
    tags: [],
    thread: guideThread,
  })
  await action('create', {
    title: 'Collection note',
    kind: 'Note',
    plain: 'Check issue 12.',
    tags: [],
    thread: guideThread,
  })
  await p.goto('/#/documents?folder=' + guideThread)
  await p.reload()
  await expect(p.locator('.primary')).toContainText('No primary page')
  await click(p, 'New page')
  await p.getByLabel('Title', { exact: true }).fill(title)
  await p.locator('textarea').fill('First outline')
  await p.locator('input[name=tags]').fill('Mutants, guide')
  await click(p, 'Create')
  await click(p, 'Make primary')
  await expect(p.locator('.filing')).toContainText('Primary page')
  await click(p, 'Link to thread')
  await p.locator('.modal select').selectOption(list)
  await click(p, 'Link document')
  await expect(p.locator('.filing')).toHaveCount(2)
  const id = new URLSearchParams(p.url().split('?')[1]).get('doc')
  await p.locator('.filing').filter({ hasText: 'Reading Guide' }).getByText('Unlink').click()
  await expect(p.locator('.filing')).toHaveCount(1)
  await p.locator('.back').click()
  await expect(p.locator('.primary')).toContainText('No primary page')
  await expect(p.locator('.entries>a')).toHaveCount(2)
  await p.locator('.trailbar a').filter({ hasText: 'X-Men' }).click()
  const destination = p.locator('.shelf a').filter({ hasText: 'Reading List' })
  if (info.project.use.hasTouch) await destination.tap()
  else {
    await destination.focus()
    await p.keyboard.press('Enter')
  }
  await p.locator('.entries>a').filter({ hasText: title }).click()
  expect(p.url()).toContain('doc=' + id)
  await click(p, 'Edit')
  await click(p, 'Import')
  const guide =
    `## Reading order

Read **the prologue** before the main run. [Reference](https://example.org/guide)

- [Issue index](#/documents?doc=${index})
- Collect the annual

| Issue | Status |
| --- | --- |
| 12 | Owned |
| 13 | Planned |

- [x] Check the order
- [ ] File notes

> Review the timeline with the companion list.

~~~js
let issue = 12
~~~

<details open><summary>Notes</summary><div data-type="detailsContent"><p>Continuity</p></div></details>

<script>window.bad=true</script><img src="https://invalid.example/test" onerror="window.bad=true">
[a](javascript:alert(1))

` +
    Array.from(
      { length: 100 },
      (_, i) =>
        '## Chapter ' +
        (i + 1) +
        '\n\n' +
        (i === 67 ? 'Cobalt sentinel protocol. ' : '') +
        'Synthetic reading notes for this chapter. '.repeat(25)
    ).join('\n\n')
  await p.getByLabel('Source', { exact: true }).fill(guide)
  await click(p, 'Preview import')
  await expect(p.locator('.sample h2')).toHaveCount(101)
  await click(p, 'Replace draft')
  const body = p.locator('.writing .tiptap')
  await expect(body.locator('table')).toHaveCount(1)
  await expect(body.locator('input[type=checkbox]')).toHaveCount(2)
  await expect(body.locator('a[href^=javascript]')).toHaveCount(0)
  await body.locator('p').first().click()
  await p.keyboard.press('End')
  await p.keyboard.type(' My note')
  await p.locator('input[type=file]').setInputFiles({
    name: 'cover.png',
    mimeType: 'image/png',
    buffer: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aH/EAAAAASUVORK5CYII=',
      'base64'
    ),
  })
  await expect(body.locator('figure')).toHaveCount(1)
  await expect(p.locator('.controls')).toContainText('Draft saved')
  await p.reload()
  await click(p, 'Resume draft')
  await expect(body).toContainText('My note')
  await publish(p, 'Reading order')
  await expect(p.locator('.paper h2')).toHaveCount(101)
  await expect(p.locator('.paper input:checked')).toHaveCount(1)
  await expect(p.locator('.paper pre')).toContainText('let issue')
  await expect(p.locator('.paper')).toContainText('Continuity')
  await expect(p.locator('.paper img')).toHaveJSProperty('complete', true)
  expect(await p.locator('.paper img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1)
  expect(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy()
  await expect(p.locator('.paper a[href^="#/documents"]')).toHaveCount(1)
  const anchor = await p.locator('.paper h2').nth(68).getAttribute('data-id')
  await action('relate', { id: index, target: id, kind: 'References' })
  await action('relate', { id: index, target: id, kind: 'Cites', version: 2, anchor })
  await shot(p, device + '-reader')
  for (const format of ['HTML', 'Markdown']) {
    await click(p, 'Export')
    const download = p.waitForEvent('download')
    await click(p, format)
    const data = await readFile(await (await download).path(), 'utf8')
    await click(p, 'Edit')
    await click(p, 'Import')
    await p.locator('.modal select').selectOption(format)
    await p.getByLabel('Source', { exact: true }).fill(data)
    await click(p, 'Preview import')
    for (const [selector, count] of [
      ['h2', 101],
      ['table', 1],
      ['input:checked', 1],
      ['figure', 1],
      ['pre', 1],
      ['a[href^=https]', 1],
    ] as const)
      await expect(p.locator('.sample ' + selector)).toHaveCount(count)
    await expect(p.locator('.sample a[href^="#/documents"]')).toHaveCount(1)
    await expect(p.locator('.sample h2').nth(68)).toHaveAttribute('data-id', anchor!)
    await click(p, 'Close')
    await p.reload()
  }
  const q = await browser.newPage({ viewport: p.viewportSize(), hasTouch: !!info.project.use.hasTouch })
  await q.goto(new URL(p.url()).origin)
  await q.getByLabel('Username').fill('bruno')
  await q.locator('#password').fill(process.env.SAMPLE_PASSWORD!)
  await click(q, 'Sign in')
  await expect(q.locator('.hero')).toBeVisible()
  await q.goto(p.url())
  expect((await q.context().cookies())[0].value !== (await p.context().cookies())[0].value).toBe(true)
  for (const page of [p, q]) {
    await click(page, 'Edit')
    await page.locator('.writing h2').first().click()
    await page.keyboard.press('End')
    await page.keyboard.type(page === p ? ' Alpha' : ' Bravo')
    await expect(page.locator('.controls')).toContainText('Draft saved')
  }
  await publish(p, 'Alpha edition')
  await expect(p.locator('article .eyebrow')).toContainText('v3')
  await publish(q, 'Other edition')
  await expect(q.locator('.notice')).toContainText('newer version')
  await shot(q, device + '-blocked-publication')
  await click(q, 'Save & close')
  await expect(q.locator('.prose h2').first()).toContainText('Alpha')
  await expect(q.locator('.notice')).toContainText('Base v2')
  await shot(q, device + '-real-conflict')
  await click(q, 'Compare')
  await expect(q.locator('.compare .insert')).toContainText('Bravo')
  await shot(q, device + '-comparison')
  await click(q, 'Review as new draft')
  await expect(q.locator('.writing h2').first()).toContainText('Bravo')
  await click(q, 'Propose')
  await q.getByLabel('Version name').fill('Merge notes')
  await click(q, 'Submit proposal')
  await click(q, 'Review proposal')
  await expect(q.locator('.compare .remove')).toContainText('Alpha')
  await click(q, 'Approve proposal')
  await expect(q.locator('article .eyebrow')).toContainText('v4')
  await expect(q.locator('.paper h2').first()).toContainText('Bravo')
  await q.close()
  await p.goto('/#/documents')
  await p.getByLabel('Search library').fill('"cobalt sentinel protocol"')
  await p.getByLabel('Tag', { exact: true }).selectOption('guide')
  await click(p, 'Apply')
  const row = p.locator('.entries>a').filter({ hasText: title })
  await expect(row).toContainText('Chapter 68')
  await expect(row.locator('mark').first()).toHaveText('Cobalt')
  if (device === 'phone')
    expect((await p.locator('.filters select').first().boundingBox())!.width).toBeGreaterThan(130)
  await row.scrollIntoViewIfNeeded()
  await shot(p, device + '-search')
  await row.click()
  await expect(p.locator('.found')).toHaveText('Chapter 68')
  await p.goBack()
  await expect(p.getByLabel('Search library')).toHaveValue('"cobalt sentinel protocol"')
  await row.click()
  await click(p, 'History')
  await p.locator('.versions a').filter({ hasText: 'v2 · Reading order' }).click()
  await expect(p.locator('article .eyebrow')).toContainText('Historical · v2')
  await click(p, 'History')
  await click(p, 'Restore v2 as new')
  await click(p, 'Confirm new version')
  await expect(p.locator('article .eyebrow')).toContainText('v5')
  await expect(p.locator('.paper h2').first()).toHaveText('Reading order')
  await click(p, 'History')
  await expect(p.locator('.versions a')).toHaveCount(5)
  await shot(p, device + '-history')
  await click(p, 'Close')
  await p.locator('.filing').filter({ hasText: 'Backlink · Cites' }).locator('a').click()
  await expect(p.locator('article h1')).toContainText('Issue index')
  await p.locator('.filing').filter({ hasText: 'References' }).locator('a').click()
  await expect(p.locator('article .eyebrow')).toContainText('v5')
  await p.goBack()
  await p.locator('.filing').filter({ hasText: 'Cites · v2' }).locator('a').click()
  await expect(p.locator('article .eyebrow')).toContainText('Historical · v2')
  await expect(p.locator('.found')).toHaveText('Chapter 68')
  await expect(p.locator('.paper img')).toHaveJSProperty('naturalWidth', 1)
  expect(posts).toEqual([])
  expect(errors).toEqual([])
})
