import { it, expect } from 'vitest'
import { filterIssues, pageFromHash, pathOf, pages } from './flows'
it('can find issue 12 by number or title', () => {
  for (const q of ['12', '#12', 'issue 12', 'change of course'])
    expect(filterIssues(q).map((r) => r.issue)).toEqual([12])
})
it('routes only to known sections', () => {
  for (const p of pages) expect(pageFromHash(pathOf(p))).toBe(p)
  expect(pageFromHash('#/unknown')).toBe('Home')
})
it('keeps unmatched search empty', () => expect(filterIssues('unlisted')).toEqual([]))
