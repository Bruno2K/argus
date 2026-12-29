import { expect, it } from 'vitest'
import { encodePassword, matches, digest } from './password'
it('verifies only the chosen passphrase and salts every digest', async () => {
  const value = 'sample password only'
  const first = await encodePassword(value)
  expect(first).not.toBe(await encodePassword(value))
  expect(await matches(value, first)).toBe(true)
  expect(await matches(value + 'x', first)).toBe(false)
})
it('uses a fixed size session digest', () => expect(digest('fixture')).toHaveLength(64))
