import { scrypt, randomBytes, timingSafeEqual, createHash } from 'node:crypto'
export const digest = (token: string) => createHash('sha256').update(token).digest('hex')
function derive(value: string, salt: string) {
  return new Promise<Buffer>((resolve, reject) =>
    scrypt(value, salt, 64, { N: 65536, r: 8, p: 1, maxmem: 96 * 1024 * 1024 }, (error, key) =>
      error ? reject(error) : resolve(key)
    )
  )
}
export async function encodePassword(value: string) {
  const salt = randomBytes(16).toString('hex')
  return salt + ':' + (await derive(value, salt)).toString('hex')
}
export async function matches(value: string, stored: string) {
  const [salt, key] = stored.split(':')
  const actual = await derive(value, salt)
  const wanted = Buffer.from(key ?? '', 'hex')
  return wanted.length === actual.length && timingSafeEqual(actual, wanted)
}
