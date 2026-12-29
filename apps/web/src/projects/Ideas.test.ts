import { expect, it } from 'vitest'
import { plansByIdea } from './Ideas'
import type { Plan } from './shared'

const plan = (id: string, version: number, ideas: string[]) =>
  ({ plan: id, version, ideas } as Plan)

it('counts each current plan once even with multiple editions and shared ideas', () => {
  const a = plan('A', 2, ['one', 'one', 'two'])
  const b = plan('B', 1, ['one'])
  const links = plansByIdea([a, b, plan('A', 1, ['one'])])
  expect(links.get('one')).toEqual([a, b])
  expect(links.get('two')).toEqual([a])
  expect(links.size).toBe(2)
})

it('drops historical links when the last current association goes away', () => {
  const links = plansByIdea([plan('A', 1, ['one']), plan('A', 2, ['two'])])
  expect(links.has('one')).toBe(false)
  expect(links.has('two')).toBe(true)
  expect(plansByIdea([]).size).toBe(0)
})
